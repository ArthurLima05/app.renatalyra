import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import { FileText, Loader2, Download } from "lucide-react";
import { baixarPdfNota, baixarXmlNota } from "@/utils/nfseDownload";
import { format } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";

const fmtBRL = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

interface NotaRow {
  id: string;
  ambiente: "teste" | "producao";
  valor: number;
  status: "emitida" | "erro" | "cancelada";
  chave_acesso: string | null;
  erro: string | null;
  created_at: string;
}

interface Props {
  sessionId: string;
  title: string;
  patientName: string;
  total: number;
  disabled?: boolean;
  disabledReason?: string;
  hasNota?: boolean;
  compact?: boolean;
  onEmitida?: () => void;
}

export function EmitirNotaDialog({ sessionId, title, patientName, total, disabled, disabledReason, hasNota, compact, onEmitida }: Props) {
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [valor, setValor] = useState("");
  const [descricao, setDescricao] = useState("TRATAMENTO ODONTOLOGICO");
  const [enviando, setEnviando] = useState(false);
  const [notas, setNotas] = useState<NotaRow[]>([]);
  const [duplicada, setDuplicada] = useState(false);
  const [baixando, setBaixando] = useState<string | null>(null);
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string } | null>(null);

  const carregarNotas = async () => {
    const { data } = await (supabase as any)
      .from("nfse_notas")
      .select("id, ambiente, valor, status, chave_acesso, erro, created_at")
      .eq("session_id", sessionId)
      .order("created_at", { ascending: false });
    setNotas((data as NotaRow[]) ?? []);
  };

  useEffect(() => {
    if (!open) return;
    setValor(total.toFixed(2).replace(".", ","));
    setDuplicada(false);
    setResultado(null);
    carregarNotas();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const baixar = async (n: NotaRow, tipo: "pdf" | "xml") => {
    setBaixando(n.id + tipo);
    const nome = `nota-${patientName.split(" ")[0]}-${format(new Date(n.created_at), "yyyy-MM-dd")}`;
    const erro = tipo === "pdf" ? await baixarPdfNota(n.id, nome) : await baixarXmlNota(n.id, nome);
    setBaixando(null);
    if (erro) {
      const aviso = erro.startsWith("O PDF oficial");
      toast({ title: aviso ? "PDF do sistema" : "Não foi possível baixar", description: erro, variant: aviso ? "default" : "destructive" });
    }
  };

  const emitir = async () => {
    const v = Number(valor.replace(/\./g, "").replace(",", "."));
    if (!(v > 0)) {
      toast({ title: "Informe o valor da nota", variant: "destructive" });
      return;
    }
    setEnviando(true);
    setResultado(null);
    try {
      const { data: sess } = await supabase.auth.getSession();
      const r = await fetch("/api/nfse", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${sess.session?.access_token ?? ""}` },
        body: JSON.stringify({ sessionId, valor: v, descricao, confirmarDuplicada: duplicada }),
      });
      const j = await r.json().catch(() => ({}));
      if (j.duplicada) {
        setDuplicada(true);
        setResultado({ ok: false, texto: "Este lançamento já tem uma nota emitida. Clique em “Emitir mesmo assim” se for outra nota." });
      } else if (j.ok) {
        setResultado({
          ok: true,
          texto: j.ambiente === "teste"
            ? "Nota de TESTE emitida (não tem valor fiscal)."
            : "Nota emitida com sucesso.",
        });
        setDuplicada(false);
        onEmitida?.();
      } else {
        setResultado({ ok: false, texto: j.erro || "Não foi possível emitir a nota." });
      }
      await carregarNotas();
    } catch {
      setResultado({ ok: false, texto: "Falha de conexão. Tente novamente." });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <>
      {compact ? (
        <Button
          variant="ghost" size="icon"
          className={`h-7 w-7 ${hasNota ? "text-emerald-600" : "text-muted-foreground hover:text-primary"}`}
          title={disabled ? disabledReason : hasNota ? "Nota fiscal emitida (ver / baixar)" : "Emitir nota fiscal"}
          onClick={() => setOpen(true)} disabled={disabled}
        >
          <FileText className="h-3.5 w-3.5" />
        </Button>
      ) : (
        <Button
          variant="outline" size="sm" className="text-xs h-8"
          title={disabled ? disabledReason : "Emitir ou baixar nota fiscal"}
          onClick={() => setOpen(true)} disabled={disabled}
        >
          <FileText className="h-3.5 w-3.5 mr-1.5" />
          {hasNota ? "Nota fiscal ✓" : "Nota fiscal"}
        </Button>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Emitir nota fiscal</DialogTitle>
            <DialogDescription>
              {patientName} · {title}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label>Valor da nota (R$)</Label>
              <Input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" />
              <p className="text-xs text-muted-foreground">Total do tratamento: {fmtBRL(total)}</p>
            </div>
            <div className="space-y-1.5">
              <Label>Descrição do serviço</Label>
              <Input value={descricao} onChange={(e) => setDescricao(e.target.value)} />
            </div>

            {resultado && (
              <p className={`text-sm rounded-md border p-2 ${resultado.ok ? "border-green-600/40 text-green-700" : "border-destructive/40 text-destructive"}`}>
                {resultado.texto}
              </p>
            )}

            {notas.length > 0 && (
              <div className="space-y-1">
                <p className="text-sm font-medium">Notas deste tratamento</p>
                {notas.map((n) => (
                  <div key={n.id} className="flex items-center justify-between gap-2 text-xs border-b border-border py-1">
                    <span>{format(new Date(n.created_at), "dd/MM/yyyy HH:mm")} · {fmtBRL(Number(n.valor))}</span>
                    <span className="flex items-center gap-1">
                      {n.ambiente === "teste" && <Badge variant="outline">teste</Badge>}
                      <Badge variant={n.status === "emitida" ? "secondary" : "destructive"}>{n.status}</Badge>
                      {n.status === "emitida" && (
                        <>
                          <Button size="sm" variant="outline" className="h-6 px-2 text-xs gap-1" disabled={baixando !== null} onClick={() => baixar(n, "pdf")}>
                            {baixando === n.id + "pdf" ? <Loader2 className="h-3 w-3 animate-spin" /> : <Download className="h-3 w-3" />}PDF
                          </Button>
                          <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" disabled={baixando !== null} onClick={() => baixar(n, "xml")}>XML</Button>
                          {n.chave_acesso && (
                            <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" asChild>
                              <a href={`https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=${n.chave_acesso}`} target="_blank" rel="noreferrer" title="Abrir a nota no portal oficial da NFS-e">Portal</a>
                            </Button>
                          )}
                        </>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Fechar</Button>
            <Button onClick={emitir} disabled={enviando}>
              {enviando && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {duplicada ? "Emitir mesmo assim" : "Emitir nota"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
