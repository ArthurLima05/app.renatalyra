// FUNÇÃO TEMPORÁRIA DE TESTE (Vercel) — emite uma NFS-e no ambiente de TESTES do governo.
// Serve só para confirmar que a Vercel consegue conectar ao governo com o certificado.
// Proteção: exige o cabeçalho x-teste igual à senha do certificado (NFSE_PFX_SENHA).
// Não emite nota real. Será substituída pela função de emissão definitiva.
import forge from 'node-forge';
import { SignedXml } from 'xml-crypto';
import https from 'node:https';
import zlib from 'node:zlib';
import crypto from 'node:crypto';

const URL_TESTE = 'https://sefin.producaorestrita.nfse.gov.br/SefinNacional/nfse';
const MUNICIPIO = '2611606';
const INSCRICAO_MUNICIPAL = '4192125';
const SERIE = '1';

function iguais(a, b) {
  const x = Buffer.from(String(a ?? ''));
  const y = Buffer.from(String(b ?? ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export default async function handler(req, res) {
  const senha = process.env.NFSE_PFX_SENHA || '';
  const pfxB64 = process.env.NFSE_PFX_B64 || '';
  if (!senha || !pfxB64) return res.status(500).json({ erro: 'variáveis do certificado ausentes' });
  if (!iguais(req.headers['x-teste'], senha)) return res.status(401).json({ erro: 'não autorizado' });

  const diag = {};
  try {
    const pfxBuf = Buffer.from(pfxB64, 'base64');
    const p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(forge.util.createBuffer(pfxBuf.toString('binary'))), senha);
    const keyBag = p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag][0];
    const certBag = p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag][0];
    const keyPem = forge.pki.privateKeyToPem(keyBag.key);
    const certPem = forge.pki.certificateToPem(certBag.cert);
    const cn = certBag.cert.subject.getField('CN').value;
    const cpf = (cn.split(':')[1] || '').replace(/\D/g, '');
    diag.certificado = 'lido';
    diag.regiao = process.env.VERCEL_REGION || '?';

    const agora = new Date(Date.now() - 60000);
    const br = new Date(agora.getTime() - 3 * 3600000);
    const p2 = (n) => String(n).padStart(2, '0');
    const dhEmi = `${br.getUTCFullYear()}-${p2(br.getUTCMonth() + 1)}-${p2(br.getUTCDate())}T${p2(br.getUTCHours())}:${p2(br.getUTCMinutes())}:${p2(br.getUTCSeconds())}-03:00`;
    const dCompet = `${br.getUTCFullYear()}-${p2(br.getUTCMonth() + 1)}-${p2(br.getUTCDate())}`;
    const nDPS = String(Math.floor(Date.now() / 1000));
    const id = `DPS${MUNICIPIO}1${cpf.padStart(14, '0')}${SERIE.padStart(5, '0')}${nDPS.padStart(15, '0')}`;
    const xml =
      `<DPS xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.02"><infDPS Id="${id}">` +
      `<tpAmb>2</tpAmb><dhEmi>${dhEmi}</dhEmi><verAplic>clinica1.0</verAplic><serie>${SERIE}</serie><nDPS>${nDPS}</nDPS>` +
      `<dCompet>${dCompet}</dCompet><tpEmit>1</tpEmit><finNFSe>0</finNFSe><cLocEmi>${MUNICIPIO}</cLocEmi>` +
      `<prest><CPF>${cpf}</CPF><IM>${INSCRICAO_MUNICIPAL}</IM><regTrib><opSimpNac>1</opSimpNac><regEspTrib>0</regEspTrib></regTrib></prest>` +
      `<toma><CPF>11144477735</CPF><xNome>PACIENTE DE TESTE</xNome></toma><indDest>0</indDest>` +
      `<serv><locPrest><cLocPrestacao>${MUNICIPIO}</cLocPrestacao></locPrest>` +
      `<cServ><cTribNac>041201</cTribNac><cTribMun>501</cTribMun><cNBS>123012300</cNBS><xDescServ>TRATAMENTO ODONTOLOGICO</xDescServ></cServ></serv>` +
      `<valores><vServPrest><vServ>1.00</vServ></vServPrest>` +
      `<trib><tribMun><tribISSQN>1</tribISSQN><tpRetISSQN>1</tpRetISSQN></tribMun><totTrib><indTotTrib>0</indTotTrib></totTrib></trib></valores>` +
      `</infDPS></DPS>`;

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
    const xmlAssinado = '<?xml version="1.0" encoding="UTF-8"?>' + sig.getSignedXml();
    diag.assinatura = 'ok';

    const corpo = JSON.stringify({ dpsXmlGZipB64: zlib.gzipSync(Buffer.from(xmlAssinado, 'utf8')).toString('base64') });

    const r = await new Promise((resolve, reject) => {
      const rq = https.request(URL_TESTE, {
        method: 'POST', pfx: pfxBuf, passphrase: senha, timeout: 30000,
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'Content-Length': Buffer.byteLength(corpo) },
      }, (rs) => {
        const partes = [];
        rs.on('data', (d) => partes.push(d));
        rs.on('end', () => resolve({ status: rs.statusCode, txt: Buffer.concat(partes).toString('utf8') }));
      });
      rq.on('timeout', () => rq.destroy(new Error('tempo esgotado')));
      rq.on('error', reject);
      rq.write(corpo);
      rq.end();
    });

    diag.httpStatus = r.status;
    let j = null;
    try { j = JSON.parse(r.txt); } catch { /* não é json */ }
    if (j && typeof j.nfseXmlGZipB64 === 'string') {
      return res.status(200).json({ ok: true, diag, chaveAcesso: j.chaveAcesso });
    }
    return res.status(200).json({ ok: false, diag, resposta: j || r.txt.slice(0, 1500) });
  } catch (e) {
    return res.status(200).json({ ok: false, diag, erro: e instanceof Error ? e.message : String(e) });
  }
}
