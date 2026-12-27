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

/** Baixa o XML da nota (guardado no banco). */
export async function baixarXmlNota(notaId: string, nome: string): Promise<string | null> {
  const { data, error } = await (supabase as any).from("nfse_notas").select("xml_nfse").eq("id", notaId).maybeSingle();
  if (error || !data?.xml_nfse) return "XML não encontrado.";
  salvar(new Blob([data.xml_nfse], { type: "application/xml" }), `${nome}.xml`);
  return null;
}

/** Baixa o PDF (DANFSe) buscando no governo. Devolve a mensagem de erro, ou null se deu certo. */
export async function baixarPdfNota(notaId: string, nome: string): Promise<string | null> {
  const { data: sess } = await supabase.auth.getSession();
  const r = await fetch(`/api/nfse-pdf?id=${encodeURIComponent(notaId)}`, {
    headers: { Authorization: `Bearer ${sess.session?.access_token ?? ""}` },
  });
  if (!r.ok) {
    const j = await r.json().catch(() => ({}));
    return j.erro || "Não foi possível baixar o PDF.";
  }
  salvar(await r.blob(), `${nome}.pdf`);
  return null;
}
