import QRCode from "qrcode";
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
 * Montado aqui, no mesmo desenho do DANFSe v2.0 do portal, a partir do XML que o governo devolveu.
 * O XML segue sendo o documento oficial.
 */
export async function abrirPdfNota(notaId: string): Promise<string | null> {
  const { data: n, error } = await (supabase as any)
    .from("nfse_notas")
    .select("xml_nfse, chave_acesso, ambiente, created_at")
    .eq("id", notaId)
    .maybeSingle();
  if (error || !n?.xml_nfse) return "Nota não encontrada.";

  const doc = new DOMParser().parseFromString(n.xml_nfse, "application/xml");
  // Lê uma tag (qualquer namespace). "dentro" limita a busca ao primeiro elemento com esse nome.
  const pega = (tag: string, dentro?: string): string => {
    const raiz = dentro ? doc.getElementsByTagName(dentro)[0] : doc.documentElement;
    return raiz?.getElementsByTagName(tag)[0]?.textContent?.trim() ?? "";
  };
  const traco = (v: string) => (v ? esc(v) : "-");
  const dataHora = (v: string) => (v ? new Date(v).toLocaleString("pt-BR") : "-");
  const data = (v: string) => {
    const m = v.match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : "-";
  };
  const moeda = (v: string) => (v ? fmtBRL(Number(v)) : "-");
  const pct = (v: string) => (v ? `${Number(v).toFixed(2).replace(".", ",")}%` : "-");

  const chave = n.chave_acesso ?? "";
  const numero = pega("nNFSe");
  const prestDoc = (pega("CPF", "emit") || pega("CNPJ", "emit")).replace(/\D/g, "");
  const tomaDoc = (pega("CPF", "toma") || pega("CNPJ", "toma")).replace(/\D/g, "");
  const enderPrest = [pega("xLgr", "emit"), pega("nro", "emit"), pega("xCpl", "emit"), pega("xBairro", "emit")].filter(Boolean).join(", ");
  const cepPrest = pega("CEP", "emit").replace(/^(\d{2})(\d{3})(\d{3})$/, "$1.$2-$3");
  const regEsp: Record<string, string> = { "0": "Nenhum", "1": "Ato Cooperado", "2": "Estimativa", "3": "Sociedade de Profissionais", "4": "Cooperativa", "5": "Profissional Autônomo", "6": "Notário ou Registrador" };
  const tribIss: Record<string, string> = { "1": "Operação Tributável", "2": "Imunidade", "3": "Exportação de Serviço", "4": "Não Incidência" };
  const retIss: Record<string, string> = { "1": "Não Retido", "2": "Retido pelo Tomador", "3": "Retido pelo Intermediário" };
  const opSimp: Record<string, string> = { "1": "Não optante", "2": "Optante - MEI", "3": "Optante - ME/EPP" };
  const ambTipo = pega("tpAmb", "infDPS") || (n.ambiente === "teste" ? "2" : "1");
  const teste = n.ambiente === "teste";

  const consulta = `https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=${chave}`;
  const qr = await QRCode.toDataURL(consulta, { margin: 0, width: 220 });

  const c = (lbl: string, val: string, extra = "") => `<div class="c ${extra}"><div class="l">${lbl}</div><div class="v">${val}</div></div>`;
  const bloco = (titulo: string, ...celulas: string[]) => `<div class="row"><div class="t">${titulo}</div>${celulas.join("")}</div>`;

  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>DANFSe ${esc(numero)}</title>
<style>
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:Arial,Helvetica,sans-serif;color:#000;font-size:9px;padding:14px 18px}
.topo{display:grid;grid-template-columns:170px 1fr 190px;align-items:center;border-bottom:1px solid #000;padding-bottom:6px}
.logo{font-weight:bold;font-size:22px;color:#1b6aa5;line-height:1}.logo small{display:block;font-size:8px;color:#666;font-weight:normal}
.cen{text-align:center;font-weight:bold;font-size:11px}.dir{text-align:right}.dir small{font-size:8px;display:block}
.row{display:grid;grid-template-columns:150px 1fr 1fr 1fr;border-bottom:1px solid #000}
.row .t{background:#e6e6e6;font-weight:bold;font-size:10px;padding:4px;display:flex;align-items:center}
.c{padding:3px 4px;min-height:26px}.l{font-weight:bold;font-size:8px}.v{font-size:10px;word-break:break-word}
.s2{grid-column:span 2}.s3{grid-column:span 3}.s4{grid-column:span 4}
.sub{display:grid;grid-template-columns:repeat(4,1fr);border-bottom:1px solid #000}
.faixa{text-align:center;border-bottom:1px solid #000;padding:2px;font-size:9px}
.chave{border-bottom:1px solid #000;padding:4px}
.qr{display:grid;grid-template-columns:1fr 170px;align-items:center}
.qr img{width:86px;height:86px;justify-self:end}.qr p{font-size:8px;margin-top:3px}
.aviso{margin:8px 0;padding:6px;border:2px solid #c00;color:#c00;font-weight:bold;text-align:center;font-size:12px}
.info{padding:6px 4px;min-height:200px;border-bottom:1px solid #000}
.fim{display:grid;grid-template-columns:1fr 1fr 2fr;border:1px solid #000;margin-top:6px}
.fim div{padding:4px;min-height:34px}
@media print{@page{size:A4;margin:8mm}body{padding:0}}
</style></head><body>
<div class="topo"><div class="logo">NFS<span style="font-size:14px">e</span><small>Nota Fiscal de Serviço eletrônica</small></div>
<div class="cen">DANFSe v2.0<br>Documento Auxiliar da NFS-e</div>
<div class="dir">Município: ${traco(pega("xLocEmi") || "Recife")} - PE<small>Ambiente Gerador: ${traco(pega("ambGer"))}</small><small>Tipo de Ambiente: ${traco(ambTipo)}</small></div></div>
<div class="chave qr"><div><div class="l">CHAVE DE ACESSO DA NFS-e</div><div class="v">${esc(chave)}</div></div><div></div></div>
<div class="qr" style="border-bottom:1px solid #000">
 <div class="sub" style="border:0;grid-template-columns:1fr 1fr 1fr">
  ${c("NÚMERO DA NFS-e", traco(numero))}${c("COMPETÊNCIA DA NFS-e", data(pega("dCompet")))}${c("DATA E HORA DA EMISSÃO DA NFS-e", dataHora(pega("dhProc")))}
  ${c("NÚMERO DA DPS", traco(pega("nDPS")))}${c("SÉRIE DA DPS", traco(pega("serie")))}${c("DATA E HORA DA EMISSÃO DA DPS", dataHora(pega("dhEmi")))}
 </div>
 <div><img src="${qr}" alt="QR Code"><p>A autenticidade desta NFS-e pode ser verificada pela leitura deste código QR ou pela consulta da chave de acesso no portal nacional da NFS-e</p></div>
</div>
${bloco("EMITENTE DA NFS-e", c("", "Prestador"), c("SITUAÇÃO DA NFS-e", "NFS-e Gerada"), c("FINALIDADE", "NFS-e regular"))}
${bloco("PRESTADOR / FORNECEDOR", c("CNPJ / CPF / NIF", traco(fmtDoc(prestDoc))), c("Indicador Municipal (Inscrição)", traco(pega("IM", "emit") || pega("IM", "prest"))), c("Telefone", traco(pega("fone", "emit"))))}
<div class="sub">${c("Nome / Nome Empresarial", traco(pega("xNome", "emit")), "s2")}${c("Município / Sigla UF", `${traco(pega("xLocEmi"))} / ${traco(pega("UF", "emit"))}`)}${c("Código IBGE / CEP", `${traco(pega("cMun", "emit"))} / ${traco(cepPrest)}`)}
${c("Endereço", traco(enderPrest), "s2")}${c("E-mail", traco(pega("email", "emit")), "s2")}
${c("Simples Nacional na Data de Competência", opSimp[pega("opSimpNac")] ?? "-", "s2")}${c("Regime de Apuração Tributária pelo SN", "-", "s2")}</div>
${bloco("TOMADOR / ADQUIRENTE", c("CNPJ / CPF / NIF", traco(fmtDoc(tomaDoc))), c("Indicador Municipal (Inscrição)", "-"), c("Telefone", "-"))}
<div class="sub">${c("Nome / Nome Empresarial", traco(pega("xNome", "toma")), "s2")}${c("Município / Sigla UF", "-")}${c("Código IBGE / CEP", "-")}
${c("Endereço", "-", "s2")}${c("E-mail", "-", "s2")}</div>
<div class="faixa">O DESTINATÁRIO É O PRÓPRIO TOMADOR/ADQUIRENTE DA OPERAÇÃO</div>
<div class="faixa">INTERMEDIÁRIO DA OPERAÇÃO NÃO IDENTIFICADO NA NFS-e</div>
${bloco("SERVIÇO PRESTADO", c("Código de Tributação Nacional/Municipal", `${traco(pega("cTribNac").replace(/^(\d{2})(\d{2})(\d{2})$/, "$1.$2.$3"))} / ${traco(pega("cTribMun"))}`), c("Código da NBS", traco(pega("cNBS").replace(/^(\d)(\d{4})(\d{2})(\d{2})$/, "$1.$2.$3.$4"))), c("Local da Prestação / Sigla UF / País", `${traco(pega("xLocPrestacao") || pega("xLocEmi"))} / PE / -`))}
<div class="sub">${c("", traco(pega("xTribNac")), "s4")}${c("Descrição do Serviço", traco(pega("xDescServ")), "s4")}</div>
${bloco("TRIBUTAÇÃO MUNICIPAL (ISSQN)", c("Tipo de Tributação do ISSQN", tribIss[pega("tribISSQN")] ?? "-"), c("Município / Sigla UF / País de Incidência do ISSQN", `${traco(pega("xLocIncid") || pega("xLocEmi"))} / PE / -`), c("", ""))}
<div class="sub">${c("Regime Especial de Tributação do ISSQN", regEsp[pega("regEspTrib")] ?? "-")}${c("Tipo de Imunidade do ISSQN", "-")}${c("Suspensão da Exigibilidade do ISSQN", "-")}${c("Número Processo Suspensão", "-")}
${c("BC ISSQN", moeda(pega("vBC")))}${c("Alíquota Aplicada", pct(pega("pAliqAplic")))}${c("Retenção do ISSQN", retIss[pega("tpRetISSQN")] ?? "-")}${c("ISSQN Apurado", moeda(pega("vISSQN")))}</div>
${bloco("TRIBUTAÇÃO FEDERAL (EXCETO CBS)", c("IRRF", "-"), c("Contribuição Previdenciária - Retida", "-"), c("Contribuições Sociais - Retidas", "-"))}
<div class="sub">${c("PIS - Débito Apuração Própria", "-")}${c("COFINS - Débito Apuração Própria", "-")}${c("Descrição Contrib. Sociais - Retidas", "-", "s2")}</div>
${bloco("VALOR TOTAL DA NFS-e", c("VALOR DA OPERAÇÃO / SERVIÇO", moeda(pega("vServ"))), c("Desconto Incondicionado", "-"), c("Desconto Condicionado", "-"))}
<div class="sub">${c("Total das Retenções (ISSQN / Federais)", "-")}${c("VALOR LÍQUIDO DA NFS-e", moeda(pega("vLiq") || pega("vServ")))}${c("Total do IBS/CBS", "-")}${c("VALOR LÍQUIDO DA NFS-e + IBS/CBS", "-")}</div>
<div class="faixa" style="text-align:left;background:#e6e6e6;font-weight:bold;font-size:10px;padding:4px">INFORMAÇÕES COMPLEMENTARES</div>
<div class="info">Totais Aproximados dos Tributos cfe. Lei nº 12.741/2012: Federais: 0,00 %; Estaduais: 0,00 %; Municipais: 0,00 %;</div>
${teste ? '<div class="aviso">NOTA DE TESTE — SEM VALOR FISCAL</div>' : ""}
<div class="fim"><div><div class="l">DATA CIENTIFICAÇÃO:</div></div><div><div class="l">IDENTIFICAÇÃO E ASSINATURA</div></div><div><div class="l">N° NFS-e / CHAVE NFS-e</div><div class="v">${esc(numero)} / ${esc(chave)}</div></div></div>
<script>window.onload=function(){setTimeout(function(){window.print()},400)}</script>
</body></html>`;

  const win = window.open("", "_blank", "width=900,height=900");
  if (!win) return "O navegador bloqueou a janela. Libere pop-ups para este site.";
  win.document.write(html);
  win.document.close();
  return null;
}

/**
 * Baixa o PDF oficial do governo. Se o governo não entregar, abre o documento montado pelo sistema.
 * Devolve uma mensagem informativa (ou erro), ou null quando baixou o oficial.
 */
export async function baixarPdfNota(notaId: string, nome: string): Promise<string | null> {
  try {
    const { data: sess } = await supabase.auth.getSession();
    const r = await fetch(`/api/nfse-pdf?id=${encodeURIComponent(notaId)}`, {
      headers: { Authorization: `Bearer ${sess.session?.access_token ?? ""}` },
    });
    if (r.ok) {
      salvar(await r.blob(), `${nome}.pdf`);
      return null;
    }
  } catch {
    /* cai para o documento do sistema */
  }
  const erro = await abrirPdfNota(notaId);
  return erro ?? "O PDF oficial do governo não está disponível agora; abri a versão montada pelo sistema.";
}
