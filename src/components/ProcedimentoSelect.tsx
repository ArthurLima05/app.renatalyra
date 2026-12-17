import { useState } from "react";
import { Check, ChevronDown, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useClinic } from "@/contexts/ClinicContext";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

// Procedimentos já usados nos planos de tratamento, com a escrita padronizada.
const PROCEDIMENTOS_BASE = [
  "Adequação do meio",
  "Aparelho autoligado estético",
  "Aparelho autoligado metálico",
  "Botox terço superior + mento",
  "Clareamento",
  "Clareamento combinado",
  "Consultas de acompanhamento",
  "Contenção 3x3 inferior",
  "Contenção móvel superior",
  "Contenções ASAI",
  "Contenções Vivera",
  "Coroa de porcelana",
  "Coroa metal free + pino de fibra",
  "Coroa provisória",
  "Coroa provisória sobre implante",
  "Coroa sobre implante",
  "Coroas provisórias em PMMA unidas",
  "Endodontia 2 condutos",
  "Endodontia 3 condutos",
  "Endodontia molar",
  "Exodontia",
  "Exodontia + implante",
  "Exodontia + implante + enxerto + coroa provisória imediata",
  "Facetas em porcelana",
  "Facetas em resina",
  "Fechamento de diastema",
  "Implante",
  "Limpeza",
  "Placas de alinhadores",
  "Plástica gengival",
  "Protocolo superior + prótese provisória",
  "Provisórios",
  "Restauração",
  "Restauração 1 face",
  "Restauração 2 faces",
  "Restauração 3 faces",
  "Restauração estética",
  "Restauração estética em dentes posteriores",
  "Restauração posterior 1 face",
  "Restauração posterior 2 faces",
  "Substituição de coroas de porcelana",
  "Tratamento clínico",
  "Tratamento Invisalign Comprehensive",
  "Tratamento Invisalign Lite",
  "Tratamento Invisalign Moderate",
];

// Os procedimentos adicionados pela clínica ficam em clinic_settings, como lista em JSON.
const CHAVE = "procedimentos_extras";

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

const lerExtras = (value?: string | null): string[] => {
  try {
    const list = JSON.parse(value || "[]");
    return Array.isArray(list) ? list.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
};

export function ProcedimentoSelect({ value, onChange, className }: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
}) {
  const { clinicSettings, updateClinicSetting } = useClinic();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const options = [...new Set([...PROCEDIMENTOS_BASE, ...lerExtras(clinicSettings[CHAVE])])]
    .sort((a, b) => a.localeCompare(b, "pt-BR"));
  const typed = search.trim().replace(/\s+/g, " ");
  const isNew = !!typed && !options.some((o) => semAcento(o) === semAcento(typed));

  const choose = (name: string) => {
    onChange(name);
    setSearch("");
    setOpen(false);
  };

  const add = async () => {
    const name = typed;
    choose(name);
    // Lê de novo antes de gravar, para não apagar o que outra pessoa acabou de adicionar.
    const { data } = await (supabase as any).from("clinic_settings").select("value").eq("key", CHAVE).maybeSingle();
    const extras = lerExtras(data?.value ?? clinicSettings[CHAVE]);
    try {
      await updateClinicSetting(CHAVE, JSON.stringify([...new Set([...extras, name])]));
      toast({ title: "Procedimento adicionado à lista" });
    } catch {
      // O erro já é mostrado por updateClinicSetting; o nome continua preenchido no campo.
    }
  };

  return (
    <Popover open={open} onOpenChange={setOpen} modal>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" role="combobox" className={cn("w-full justify-between font-normal", className)}>
          <span className={cn("truncate", !value && "text-muted-foreground")}>{value || "Selecione o procedimento..."}</span>
          <ChevronDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] min-w-[260px] p-0" align="start">
        <Command filter={(item, query) => (semAcento(item).includes(semAcento(query)) ? 1 : 0)}>
          <CommandInput placeholder="Buscar procedimento..." value={search} onValueChange={setSearch} />
          <CommandList>
            <CommandEmpty className="py-6 text-center text-sm text-muted-foreground">Nenhum procedimento encontrado.</CommandEmpty>
            <CommandGroup>
              {options.map((name) => (
                <CommandItem key={name} value={name} onSelect={() => choose(name)}>
                  <Check className={cn("mr-2 h-4 w-4 shrink-0", value === name ? "opacity-100" : "opacity-0")} />
                  {name}
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
          {isNew && (
            <div className="border-t p-1">
              <button
                type="button"
                className="flex w-full items-center gap-2 rounded-sm px-3 py-2 text-left text-sm font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                onClick={add}
              >
                <Plus className="h-4 w-4 shrink-0" />
                <span className="truncate">Adicionar “{typed}”</span>
              </button>
            </div>
          )}
        </Command>
      </PopoverContent>
    </Popover>
  );
}
