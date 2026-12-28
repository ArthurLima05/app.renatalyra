// Cancela uma NFS-e já emitida (evento 101101 do Portal Nacional).
// Usa o login de quem pediu; o banco confere a permissão. Só marca "cancelada" no sistema
// depois que o governo confirmar o cancelamento.
import forge from 'node-forge';
import { SignedXml } from 'xml-crypto';
import { createClient } from '@supabase/supabase-js';
import https from 'node:https';
import zlib from 'node:zlib';

const BASES = {
  teste: 'https://sefin.producaorestrita.nfse.gov.br/SefinNacional/nfse/',
  producao: 'https://sefin.nfse.gov.br/SefinNacional/nfse/',
};
const p2 = (n) => String(n).padStart(2, '0');
const limpar = (s) => String(s).replace(/[<>&"']/g, ' ').replace(/\s+/g, ' ').trim();

function assinar(xml, keyPem, certPem) {
  const sig = new SignedXml({
    privateKey: keyPem,
    publicCert: certPem,
    signatureAlgorithm: 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256',
    canonicalizationAlgorithm: 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315',
  });
  sig.addReference({
    xpath: "//*[local-name(.)='infPedReg']",
    transforms: ['http://www.w3.org/2000/09/xmldsig#enveloped-signature', 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315'],
    digestAlgorithm: 'http://www.w3.org/2001/04/xmlenc#sha256',
  });
  sig.computeSignature(xml, { location: { reference: "//*[local-name(.)='infPedReg']", action: 'after' } });
  return '<?xml version="1.0" encoding="UTF-8"?>' + sig.getSignedXml();
}

function enviar(url, pfxBuf, senha, corpo) {
  return new Promise((resolve, reject) => {
    const rq = https.request(url, {
      method: 'POST', pfx: pfxBuf, passphrase: senha, timeout: 30000,
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'Content-Length': Buffer.byteLength(corpo) },
    }, (rs) => {
      const partes = [];
      rs.on('data', (d) => partes.push(d));
      rs.on('end', () => resolve({ status: rs.statusCode, txt: Buffer.concat(partes).toString('utf8') }));
    });
    rq.on('timeout', () => rq.destroy(new Error('tempo esgotado ao falar com o governo')));
    rq.on('error', reject);
    rq.write(corpo);
    rq.end();
  });
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, erro: 'método não permitido' });
  const senha = process.env.NFSE_PFX_SENHA || '';
  const pfxB64 = process.env.NFSE_PFX_B64 || '';
  if (!senha || !pfxB64) return res.status(500).json({ ok: false, erro: 'Certificado não configurado na Vercel.' });

  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ ok: false, erro: 'Faça login novamente.' });
  const sb = createClient(process.env.VITE_SUPABASE_URL, process.env.VITE_SUPABASE_PUBLISHABLE_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: u, error: eu } = await sb.auth.getUser(token);
  if (eu || !u?.user) return res.status(401).json({ ok: false, erro: 'Sessão inválida. Faça login novamente.' });

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const notaId = String(body.notaId || '');
  const motivo = limpar(body.motivo || '');
  const cMotivo = ['1', '2', '9'].includes(String(body.codigo)) ? String(body.codigo) : '1';
  if (motivo.length < 15) return res.status(400).json({ ok: false, erro: 'Descreva o motivo com pelo menos 15 letras.' });

  const { data: nota } = await sb.from('nfse_notas').select('id, ambiente, chave_acesso, status').eq('id', notaId).maybeSingle();
  if (!nota?.chave_acesso) return res.status(404).json({ ok: false, erro: 'Nota não encontrada.' });
  if (nota.status !== 'emitida') return res.status(400).json({ ok: false, erro: 'Esta nota não está emitida.' });
  const ambiente = nota.ambiente;
  if (!/^[0-9A-Za-z]{50}$/.test(nota.chave_acesso)) return res.status(400).json({ ok: false, erro: 'Chave de acesso inválida.' });

  try {
    const pfxBuf = Buffer.from(pfxB64, 'base64');
    const p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(forge.util.createBuffer(pfxBuf.toString('binary'))), senha);
    const keyBag = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag][0];
    const certBag = p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag][0];
    const keyPem = forge.pki.privateKeyToPem(keyBag.key);
    const certPem = forge.pki.certificateToPem(certBag.cert);
    const cpf = ((certBag.cert.subject.getField('CN').value.split(':')[1]) || '').replace(/\D/g, '');
    if (cpf.length !== 11) throw new Error('Não consegui ler o CPF do certificado.');

    const br = new Date(Date.now() - 60000 - 3 * 3600000);
    const dhEvento = `${br.getUTCFullYear()}-${p2(br.getUTCMonth() + 1)}-${p2(br.getUTCDate())}T${p2(br.getUTCHours())}:${p2(br.getUTCMinutes())}:${p2(br.getUTCSeconds())}-03:00`;
    // Teste usa o layout 1.02; produção usa o 1.01 (que ainda tem o número do pedido de registro).
    const v102 = ambiente !== 'producao';
    const id = `PRE${nota.chave_acesso}101101${v102 ? '' : '001'}`;
    const xml =
      `<pedRegEvento xmlns="http://www.sped.fazenda.gov.br/nfse" versao="${v102 ? '1.02' : '1.01'}"><infPedReg Id="${id}">` +
      `<tpAmb>${ambiente === 'producao' ? 1 : 2}</tpAmb><verAplic>clinica1.0</verAplic><dhEvento>${dhEvento}</dhEvento>` +
      `<CPFAutor>${cpf}</CPFAutor><chNFSe>${nota.chave_acesso}</chNFSe>${v102 ? '' : '<nPedRegEvento>001</nPedRegEvento>'}` +
      `<e101101><xDesc>Cancelamento de NFS-e</xDesc><cMotivo>${cMotivo}</cMotivo><xMotivo>${motivo.slice(0, 255)}</xMotivo></e101101>` +
      `</infPedReg></pedRegEvento>`;
    const xmlAssinado = assinar(xml, keyPem, certPem);

    const corpo = JSON.stringify({ pedidoRegistroEventoXmlGZipB64: zlib.gzipSync(Buffer.from(xmlAssinado, 'utf8')).toString('base64') });
    const r = await enviar(`${BASES[ambiente]}${nota.chave_acesso}/eventos`, pfxBuf, senha, corpo);
    let j = null;
    try { j = JSON.parse(r.txt); } catch { /* resposta não é JSON */ }

    if (j && typeof j.eventoXmlGZipB64 === 'string') {
      const { error: em } = await sb.rpc('nfse_marcar_cancelada', { p_id: nota.id, p_motivo: motivo });
      return res.status(200).json({ ok: true, ambiente, salvou: !em });
    }
    const msg = j?.erros
      ? j.erros.map((e) => `${e.Codigo || ''} ${e.Descricao || ''} ${e.Complemento || ''}`.trim()).join(' | ')
      : (r.txt || `HTTP ${r.status}`).slice(0, 800);
    return res.status(200).json({ ok: false, ambiente, erro: `O governo recusou o cancelamento: ${msg}` });
  } catch (e) {
    return res.status(200).json({ ok: false, ambiente, erro: e instanceof Error ? e.message : String(e) });
  }
}
