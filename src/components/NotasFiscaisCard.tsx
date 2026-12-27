import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Download, FileText } from "lucide-react";
import { baixarPdfNota, baixarXmlNota } from "@/utils/nfseDownload";
import { useToast } from "@/hooks/use-toast";
import { format, startOfMonth, addMonths } from "date-fns";
import { ptBR } from "date-fns/locale";
import * as XLSX from "xlsx";
import { supabase } from "@/integrations/supabase/client";

interface NotaRow {
  id: string;
  ambiente: "teste" | "producao";
  n_dps: number;
  valor: number;
  descricao: string;
  tomador_nome: string;
  tomador_cpf: string;
  status: "emitida" | "erro" | "cancelada";
  chave_acesso: string | null;
  created_at: string;
}

const fmtBRL = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const fmtCpf = (c: string) => c.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");

export function NotasFiscaisCard({ mes }: { mes: Date }) {
  const [notas, setNotas] = useState<NotaRow[]>([]);
  const [carregando, setCarregando] = useState(true);
  const { toast } = useToast();

  const baixar = async (n: NotaRow, tipo: "pdf" | "xml") => {
    const nome = `nota-${n.tomador_nome.split(" ")[0]}-${format(new Date(n.created_at), "yyyy-MM-dd")}`;
    const erro = tipo === "pdf" ? await baixarPdfNota(n.id, nome) : await baixarXmlNota(n.id, nome);
    if (erro) {
      const aviso = erro.startsWith("O PDF oficial");
      toast({ title: aviso ? "PDF do sistema" : "Não foi possível baixar", description: erro, variant: aviso ? "default" : "destructive" });
    }
  };

  useEffect(() => {
    let vivo = true;
    (async () => {
      setCarregando(true);
      const ini = startOfMonth(mes);
      const { data } = await (supabase as any)
        .from("nfse_notas")
        .select("id, ambiente, n_dps, valor, descricao, tomador_nome, tomador_cpf, status, chave_acesso, created_at")
        .neq("status", "erro")
        .gte("created_at", ini.toISOString())
        .lt("created_at", addMonths(ini, 1).toISOString())
        .order("created_at", { ascending: false });
      if (vivo) {
        setNotas((data as NotaRow[]) ?? []);
        setCarregando(false);
      }
    })();
    return () => { vivo = false; };
  }, [mes]);

  const total = notas.filter((n) => n.status === "emitida" && n.ambiente === "producao").reduce((s, n) => s + Number(n.valor), 0);
  const mesLabel = format(mes, "MMMM yyyy", { locale: ptBR });

  const exportar = () => {
    const linhas = [
      [`NOTAS FISCAIS - ${mesLabel.toUpperCase()}`], [],
      ["Data", "Paciente", "CPF", "Valor", "Descrição", "Status", "Ambiente", "Chave de acesso"],
      ...notas.map((n) => [
        format(new Date(n.created_at), "dd/MM/yyyy HH:mm"), n.tomador_nome, fmtCpf(n.tomador_cpf), Number(n.valor),
        n.descricao, n.status, n.ambiente === "teste" ? "TESTE" : "Produção", n.chave_acesso ?? "",
      ]),
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(linhas), "Notas");
    XLSX.writeFile(wb, `Notas_fiscais_${format(mes, "MM-yyyy")}.xlsx`);
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
          <div className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-primary" />
            <CardTitle className="text-lg sm:text-xl">Notas Fiscais</CardTitle>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-sm text-muted-foreground capitalize">{mesLabel} · {fmtBRL(total)} emitidos</span>
            <Button variant="outline" size="sm" className="gap-2 h-8" onClick={exportar} disabled={notas.length === 0}>
              <Download className="h-4 w-4" />Excel
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent>
        {carregando ? (
          <p className="text-center text-muted-foreground py-6 text-sm">Carregando…</p>
        ) : notas.length === 0 ? (
          <p className="text-center text-muted-foreground py-6 text-sm">Nenhuma nota neste mês</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Data</TableHead>
                  <TableHead>Paciente</TableHead>
                  <TableHead className="text-right">Valor</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {notas.map((n) => (
                  <TableRow key={n.id}>
                    <TableCell className="whitespace-nowrap">{format(new Date(n.created_at), "dd/MM/yyyy")}</TableCell>
                    <TableCell>{n.tomador_nome}</TableCell>
                    <TableCell className="text-right whitespace-nowrap">{fmtBRL(Number(n.valor))}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      <span className="flex items-center gap-1">
                        {n.ambiente === "teste" && <Badge variant="outline">teste</Badge>}
                        <Badge variant={n.status === "emitida" ? "secondary" : "destructive"}>{n.status}</Badge>
                      </span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right">
                      {n.status === "emitida" && (
                        <>
                          <Button size="sm" variant="outline" className="h-7 px-2 text-xs gap-1" onClick={() => baixar(n, "pdf")}><Download className="h-3 w-3" />PDF</Button>
                          <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => baixar(n, "xml")}>XML</Button>
                          {n.chave_acesso && (
                            <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" asChild>
                              <a href={`https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=${n.chave_acesso}`} target="_blank" rel="noreferrer" title="Abrir a nota no portal oficial da NFS-e">Portal</a>
                            </Button>
                          )}
                        </>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
