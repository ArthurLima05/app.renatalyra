// Busca o PDF oficial (DANFSe) de uma nota já emitida, direto no governo.
// Usa o login de quem pediu (o banco confere a permissão). Se o governo não entregar, devolve erro
// e a tela usa o documento montado pelo sistema como reserva.
import { createClient } from '@supabase/supabase-js';
import https from 'node:https';

const URLS = {
  teste: 'https://adn.producaorestrita.nfse.gov.br/danfse/',
  producao: 'https://adn.nfse.gov.br/danfse/',
};

export default async function handler(req, res) {
  const senha = process.env.NFSE_PFX_SENHA || '';
  const pfxB64 = process.env.NFSE_PFX_B64 || '';
  if (!senha || !pfxB64) return res.status(500).json({ ok: false, erro: 'Certificado não configurado.' });

  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ ok: false, erro: 'Faça login novamente.' });
  const sb = createClient(process.env.VITE_SUPABASE_URL, process.env.VITE_SUPABASE_PUBLISHABLE_KEY, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: u, error: eu } = await sb.auth.getUser(token);
  if (eu || !u?.user) return res.status(401).json({ ok: false, erro: 'Sessão inválida.' });

  const id = String(req.query?.id || '');
  const { data: nota } = await sb.from('nfse_notas').select('ambiente, chave_acesso').eq('id', id).maybeSingle();
  if (!nota?.chave_acesso || !/^[A-Za-z0-9]{40,60}$/.test(nota.chave_acesso)) {
    return res.status(404).json({ ok: false, erro: 'Nota não encontrada.' });
  }

  try {
    const r = await new Promise((resolve, reject) => {
      const rq = https.request(URLS[nota.ambiente] + nota.chave_acesso, {
        method: 'GET', pfx: Buffer.from(pfxB64, 'base64'), passphrase: senha, timeout: 25000,
        headers: { Accept: 'application/pdf' },
      }, (rs) => {
        const partes = [];
        rs.on('data', (d) => partes.push(d));
        rs.on('end', () => resolve({ status: rs.statusCode, corpo: Buffer.concat(partes) }));
      });
      rq.on('timeout', () => rq.destroy(new Error('tempo esgotado')));
      rq.on('error', reject);
      rq.end();
    });
    if (r.status === 200 && r.corpo.slice(0, 4).toString() === '%PDF') {
      res.setHeader('Content-Type', 'application/pdf');
      return res.status(200).send(r.corpo);
    }
    return res.status(502).json({ ok: false, erro: `Governo respondeu ${r.status}` });
  } catch (e) {
    return res.status(502).json({ ok: false, erro: e instanceof Error ? e.message : String(e) });
  }
}
