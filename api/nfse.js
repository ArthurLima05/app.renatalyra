// Emissão de NFS-e (Portal Nacional) a partir de um lançamento financeiro pago.
// Roda na Vercel (Node) porque o governo exige conexão com certificado digital (mTLS),
// o que a função do Supabase não consegue fazer.
//
// Variáveis na Vercel:
//   NFSE_PFX_B64, NFSE_PFX_SENHA  certificado A1 (arquivo em base64 e senha)
//   NFSE_AMBIENTE                 "teste" (padrão) ou "producao"
//   VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY  (já existem)
import forge from 'node-forge';
import { SignedXml } from 'xml-crypto';
import { createClient } from '@supabase/supabase-js';
import https from 'node:https';
import zlib from 'node:zlib';

const MUNICIPIO = '2611606'; // Recife
const INSCRICAO_MUNICIPAL = '4192125';
const SERIE = '1';
const URLS = {
  teste: 'https://sefin.producaorestrita.nfse.gov.br/SefinNacional/nfse',
  producao: 'https://sefin.nfse.gov.br/SefinNacional/nfse',
};

const semAcento = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[<>&"']/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase();
const p2 = (n) => String(n).padStart(2, '0');

function assinar(xml, keyPem, certPem) {
  const sig = new SignedXml({
    privateKey: keyPem,
    publicCert: certPem,
    signatureAlgorithm: 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256',
    canonicalizationAlgorithm: 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315',
  });
  sig.addReference({
    xpath: "//*[local-name(.)='infDPS']",
    transforms: ['http://www.w3.org/2000/09/xmldsig#enveloped-signature', 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315'],
    digestAlgorithm: 'http://www.w3.org/2001/04/xmlenc#sha256',
  });
  sig.computeSignature(xml, { location: { reference: "//*[local-name(.)='infDPS']", action: 'after' } });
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

  const ambiente = process.env.NFSE_AMBIENTE === 'producao' ? 'producao' : 'teste';
  const senha = process.env.NFSE_PFX_SENHA || '';
  const pfxB64 = process.env.NFSE_PFX_B64 || '';
  if (!senha || !pfxB64) return res.status(500).json({ ok: false, erro: 'Certificado não configurado na Vercel.' });

  // 1) Quem está pedindo? Usa o login da pessoa; o banco confere a permissão (RLS).
  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ ok: false, erro: 'Faça login novamente.' });
  const sb = createClient(process.env.VITE_SUPABASE_URL, process.env.VITE_SUPABASE_PUBLISHABLE_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: u, error: eu } = await sb.auth.getUser(token);
  if (eu || !u?.user) return res.status(401).json({ ok: false, erro: 'Sessão inválida. Faça login novamente.' });
  const userId = u.user.id;

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const sessionId = String(body.sessionId || '');
  if (!sessionId) return res.status(400).json({ ok: false, erro: 'Lançamento não informado.' });

  // 2) Dados do lançamento e do paciente (lidos pelo banco, não confiados ao navegador).
  const { data: sessao, error: ep } = await sb.from('sessions').select('id, patient_id, amount, payment_status').eq('id', sessionId).maybeSingle();
  if (ep || !sessao) return res.status(404).json({ ok: false, erro: 'Lançamento não encontrado.' });
  const totalPlano = Math.round(Number(sessao.amount) * 100) / 100;
  const { data: pagas } = await sb.from('installments').select('id').eq('session_id', sessionId).eq('paid', true).limit(1);
  if (sessao.payment_status !== 'pago' && !pagas?.length) {
    return res.status(400).json({ ok: false, erro: 'Registre um pagamento antes de emitir a nota.' });
  }
  const { data: pac } = await sb.from('patients').select('id, full_name, cpf').eq('id', sessao.patient_id).maybeSingle();
  if (!pac) return res.status(404).json({ ok: false, erro: 'Paciente não encontrado.' });

  const cpfTomador = String(body.tomadorCpf || pac.cpf || '').replace(/\D/g, '');
  if (cpfTomador.length !== 11) return res.status(400).json({ ok: false, erro: 'O paciente precisa ter um CPF válido (11 números) no cadastro.' });
  const nomeTomador = semAcento(body.tomadorNome || pac.full_name || '');
  if (!nomeTomador) return res.status(400).json({ ok: false, erro: 'Paciente sem nome.' });

  const valor = Math.round(Number(body.valor ?? totalPlano) * 100) / 100;
  if (!(valor > 0)) return res.status(400).json({ ok: false, erro: 'Valor da nota deve ser maior que zero.' });
  const descricao = semAcento(body.descricao || 'TRATAMENTO ODONTOLOGICO').slice(0, 500);

  // 3) Evita emitir duas vezes a nota do mesmo tratamento por engano.
  const { data: jaTem } = await sb.from('nfse_notas').select('id').eq('session_id', sessionId).eq('ambiente', ambiente).eq('status', 'emitida').limit(1);
  if (jaTem?.length && !body.confirmarDuplicada) {
    return res.status(409).json({ ok: false, duplicada: true, erro: 'Este lançamento já tem uma nota emitida.' });
  }

  const registrarErro = async (nDps, msg) => {
    await sb.from('nfse_notas').insert({
      patient_id: pac.id, session_id: sessionId, ambiente, serie: SERIE, n_dps: nDps, valor, descricao,
      tomador_cpf: cpfTomador, tomador_nome: nomeTomador, status: 'erro', erro: String(msg).slice(0, 2000), emitida_por: userId,
    });
  };

  let nDps = 0;
  try {
    const { data: n, error: en } = await sb.rpc('nfse_proximo_numero');
    if (en || n == null) return res.status(403).json({ ok: false, erro: 'Você não tem permissão para emitir notas.' });
    nDps = Number(n);

    // 4) Certificado.
    const pfxBuf = Buffer.from(pfxB64, 'base64');
    const p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(forge.util.createBuffer(pfxBuf.toString('binary'))), senha);
    const keyBag = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag][0];
    const certBag = p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag][0];
    const keyPem = forge.pki.privateKeyToPem(keyBag.key);
    const certPem = forge.pki.certificateToPem(certBag.cert);
    const cpfPrest = ((certBag.cert.subject.getField('CN').value.split(':')[1]) || '').replace(/\D/g, '');
    if (cpfPrest.length !== 11) throw new Error('Não consegui ler o CPF do certificado.');

    // 5) DPS (documento que o governo transforma em nota).
    const br = new Date(Date.now() - 60000 - 3 * 3600000);
    const dhEmi = `${br.getUTCFullYear()}-${p2(br.getUTCMonth() + 1)}-${p2(br.getUTCDate())}T${p2(br.getUTCHours())}:${p2(br.getUTCMinutes())}:${p2(br.getUTCSeconds())}-03:00`;
    const dCompet = dhEmi.slice(0, 10);
    const id = `DPS${MUNICIPIO}1${cpfPrest.padStart(14, '0')}${SERIE.padStart(5, '0')}${String(nDps).padStart(15, '0')}`;
    // Teste: o governo ainda não conhece a Dra. como autônoma (usa 0). Produção: 5 = Profissional Autônomo.
    const regEsp = ambiente === 'producao' ? 5 : 0;
    // Teste usa o layout 1.02; produção ainda usa o 1.01 (sem finNFSe e indDest; descrição antes da NBS).
    const v102 = ambiente !== 'producao';
    const xml =
      `<DPS xmlns="http://www.sped.fazenda.gov.br/nfse" versao="${v102 ? '1.02' : '1.01'}"><infDPS Id="${id}">` +
      `<tpAmb>${ambiente === 'producao' ? 1 : 2}</tpAmb><dhEmi>${dhEmi}</dhEmi><verAplic>clinica1.0</verAplic><serie>${SERIE}</serie><nDPS>${nDps}</nDPS>` +
      `<dCompet>${dCompet}</dCompet><tpEmit>1</tpEmit>${v102 ? '<finNFSe>0</finNFSe>' : ''}<cLocEmi>${MUNICIPIO}</cLocEmi>` +
      `<prest><CPF>${cpfPrest}</CPF><IM>${INSCRICAO_MUNICIPAL}</IM><regTrib><opSimpNac>1</opSimpNac><regEspTrib>${regEsp}</regEspTrib></regTrib></prest>` +
      `<toma><CPF>${cpfTomador}</CPF><xNome>${nomeTomador}</xNome></toma>${v102 ? '<indDest>0</indDest>' : ''}` +
      `<serv><locPrest><cLocPrestacao>${MUNICIPIO}</cLocPrestacao></locPrest>` +
      `<cServ><cTribNac>041201</cTribNac><cTribMun>501</cTribMun>${v102 ? `<cNBS>123012300</cNBS><xDescServ>${descricao}</xDescServ>` : `<xDescServ>${descricao}</xDescServ><cNBS>123012300</cNBS>`}</cServ></serv>` +
      `<valores><vServPrest><vServ>${valor.toFixed(2)}</vServ></vServPrest>` +
      `<trib><tribMun><tribISSQN>1</tribISSQN><tpRetISSQN>1</tpRetISSQN></tribMun><totTrib><indTotTrib>0</indTotTrib></totTrib></trib></valores>` +
      `</infDPS></DPS>`;
    const xmlAssinado = assinar(xml, keyPem, certPem);

    // 6) Envio ao governo.
    const corpo = JSON.stringify({ dpsXmlGZipB64: zlib.gzipSync(Buffer.from(xmlAssinado, 'utf8')).toString('base64') });
    const r = await enviar(URLS[ambiente], pfxBuf, senha, corpo);
    let j = null;
    try { j = JSON.parse(r.txt); } catch { /* resposta não é JSON */ }

    if (j && typeof j.nfseXmlGZipB64 === 'string' && j.chaveAcesso) {
      const xmlNfse = zlib.gunzipSync(Buffer.from(j.nfseXmlGZipB64, 'base64')).toString('utf8');
      const { error: ei } = await sb.from('nfse_notas').insert({
        patient_id: pac.id, session_id: sessionId, ambiente, serie: SERIE, n_dps: nDps, valor, descricao,
        tomador_cpf: cpfTomador, tomador_nome: nomeTomador, status: 'emitida',
        chave_acesso: j.chaveAcesso, xml_nfse: xmlNfse, emitida_por: userId,
      });
      return res.status(200).json({ ok: true, ambiente, chaveAcesso: j.chaveAcesso, valor, salvou: !ei });
    }

    const motivo = j?.erros
      ? j.erros.map((e) => `${e.Codigo || ''} ${e.Descricao || ''} ${e.Complemento || ''}`.trim()).join(' | ')
      : (r.txt || `HTTP ${r.status}`).slice(0, 800);
    await registrarErro(nDps, motivo);
    return res.status(200).json({ ok: false, ambiente, erro: `O governo recusou a nota: ${motivo}` });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (nDps) await registrarErro(nDps, msg);
    return res.status(200).json({ ok: false, ambiente, erro: msg });
  }
}
