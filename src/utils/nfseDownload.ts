import { supabase } from "@/integrations/supabase/client";

function salvar(blob: Blob, nome: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nome;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
const fmtBRL = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmtCpf = (c: string) => c.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
const fmtCnpj = (c: string) => c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
const fmtDoc = (d: string) => (d.length === 11 ? fmtCpf(d) : d.length === 14 ? fmtCnpj(d) : d);

/** Baixa o XML da nota (guardado no banco). É o documento fiscal oficial. */
export async function baixarXmlNota(notaId: string, nome: string): Promise<string | null> {
  const { data, error } = await (supabase as any).from("nfse_notas").select("xml_nfse").eq("id", notaId).maybeSingle();
  if (error || !data?.xml_nfse) return "XML não encontrado.";
  salvar(new Blob([data.xml_nfse], { type: "application/xml" }), `${nome}.xml`);
  return null;
}

/**
 * Abre o documento da nota (DANFSe) para imprimir ou "Salvar como PDF".
 * É montado aqui a partir do XML que o governo devolveu; o XML segue sendo o documento oficial.
 */
export async function abrirPdfNota(notaId: string): Promise<string | null> {
  const { data: n, error } = await (supabase as any)
    .from("nfse_notas")
    .select("xml_nfse, chave_acesso, ambiente, valor, descricao, tomador_nome, tomador_cpf, created_at")
    .eq("id", notaId)
    .maybeSingle();
  if (error || !n?.xml_nfse) return "Nota não encontrada.";

  const doc = new DOMParser().parseFromString(n.xml_nfse, "application/xml");
  const pega = (tag: string, dentro?: string): string => {
    const raiz: ParentNode = dentro ? (doc.getElementsByTagName(dentro)[0] ?? doc) : doc;
    return (raiz as Element | Document).getElementsByTagName(tag)[0]?.textContent?.trim() ?? "";
  };
  const numero = pega("nNFSe");
  const emissao = pega("dhProc") || pega("dhEmi") || n.created_at;
  const prestNome = pega("xNome", "emit");
  const prestDoc = pega("CPF", "emit") || pega("CNPJ", "emit");
  const prestIm = pega("IM", "emit") || pega("IM", "prest");
  const local = pega("xLocEmi") || "Recife";
  const dataFmt = new Date(emissao).toLocaleString("pt-BR");
  const teste = n.ambiente === "teste";

  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>NFS-e ${esc(numero)}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:Arial,Helvetica,sans-serif;color:#222;padding:28px;font-size:12px}
h1{font-size:16px}h2{font-size:11px;text-transform:uppercase;letter-spacing:.05em;color:#555;margin:16px 0 6px;border-bottom:1px solid #ccc;padding-bottom:3px}
.topo{display:flex;justify-content:space-between;align-items:flex-start;border:1px solid #999;padding:12px}
.r{text-align:right}.mut{color:#666}.chave{font-family:monospace;font-size:11px;word-break:break-all}
.linha{display:flex;gap:24px;margin:3px 0}.linha div{flex:1}
.lbl{font-size:10px;color:#666;text-transform:uppercase}
.valor{font-size:18px;font-weight:bold}
.aviso{margin-top:14px;padding:8px;border:2px solid #c00;color:#c00;font-weight:bold;text-align:center}
.rodape{margin-top:20px;font-size:10px;color:#666}
@media print{body{padding:12px}}
</style></head><body>
<div class="topo"><div><h1>DANFSe — Documento Auxiliar da NFS-e</h1><div class="mut">Nota Fiscal de Serviço Eletrônica Nacional</div></div>
<div class="r"><div class="lbl">Número</div><div class="valor">${esc(numero || "—")}</div><div class="mut">Emitida em ${esc(dataFmt)}</div></div></div>
<h2>Chave de acesso</h2><div class="chave">${esc(n.chave_acesso ?? "")}</div>
<h2>Prestador</h2>
<div class="linha"><div><div class="lbl">Nome</div>${esc(prestNome)}</div><div><div class="lbl">CPF/CNPJ</div>${esc(fmtDoc(prestDoc))}</div><div><div class="lbl">Inscrição municipal</div>${esc(prestIm)}</div></div>
<h2>Tomador</h2>
<div class="linha"><div><div class="lbl">Nome</div>${esc(n.tomador_nome)}</div><div><div class="lbl">CPF</div>${esc(fmtCpf(n.tomador_cpf))}</div></div>
<h2>Serviço</h2>
<div class="linha"><div><div class="lbl">Descrição</div>${esc(n.descricao)}</div></div>
<div class="linha"><div><div class="lbl">Município</div>${esc(local)}</div><div><div class="lbl">Código de tributação nacional</div>04.12.01 — Odontologia</div></div>
<h2>Valor</h2><div class="valor">${esc(fmtBRL(Number(n.valor)))}</div>
${teste ? '<div class="aviso">NOTA DE TESTE — SEM VALOR FISCAL</div>' : ""}
<div class="rodape">A validade desta nota é verificada pelo XML e pela chave de acesso. Consulta pública: https://www.nfse.gov.br/consultapublica</div>
<script>window.onload=function(){setTimeout(function(){window.print()},300)}</script>
</body></html>`;

  const win = window.open("", "_blank", "width=900,height=800");
  if (!win) return "O navegador bloqueou a janela. Libere pop-ups para este site.";
  win.document.write(html);
  win.document.close();
  return null;
}
