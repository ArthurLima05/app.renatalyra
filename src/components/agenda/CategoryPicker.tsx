import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAppointmentCategories } from "@/contexts/AppointmentCategoriesContext";
import { cn } from "@/lib/utils";

const NO_CATEGORY = "__none__";

/** Seletor de etiqueta (lista com a cor de cada uma). */
export function CategoryPicker({ value, onChange, size = "md" }: { value?: string; onChange: (category: string | null) => void; size?: "sm" | "md" }) {
  const { categories, dotFor } = useAppointmentCategories();
  return (
    <Select value={value || NO_CATEGORY} onValueChange={(v) => onChange(v === NO_CATEGORY ? null : v)}>
      <SelectTrigger className={cn(size === "sm" && "h-8 text-sm")}>
        <SelectValue placeholder="Selecione a etiqueta" />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NO_CATEGORY}>
          <span className="flex items-center gap-2 text-muted-foreground">
            <span className="h-2.5 w-2.5 rounded-full border border-muted-foreground/40" />
            Sem etiqueta
          </span>
        </SelectItem>
        {categories.map((cat) => (
          <SelectItem key={cat.id} value={cat.name}>
            <span className="flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full flex-shrink-0" style={{ backgroundColor: dotFor(cat.name) }} />
              {cat.name}
            </span>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
