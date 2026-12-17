export const DENTIST_VARS: Record<string, { bgVar: string; textVar: string }> = {
  "Renata Lyra":    { bgVar: "--dentist-renata-bg",   textVar: "--dentist-renata-text" },
  "Dione Melo":     { bgVar: "--dentist-dione-bg",    textVar: "--dentist-dione-text" },
  "Juliano Borelli":{ bgVar: "--dentist-juliano-bg",  textVar: "--dentist-juliano-text" },
  "Romulo Ferreira":{ bgVar: "--dentist-romulo-bg",   textVar: "--dentist-romulo-text" },
};

const DEFAULT_STYLE = {
  backgroundColor: "hsl(var(--muted))",
  color: "hsl(var(--muted-foreground))",
} as const;

// Compara sem diferenciar maiúsculas, acentos ou "Dr./Dra.", pois o nome é digitado no cadastro.
export const normalizeDentistName = (name: string) =>
  name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/^dra?\.?\s+/, "").replace(/\s+/g, " ").trim();

const VARS_BY_NAME = new Map(Object.entries(DENTIST_VARS).map(([name, vars]) => [normalizeDentistName(name), vars]));

/** Cor forte do dentista: faixa e iniciais que o identificam na consulta. */
export function dentistAccent(name: string | undefined): string {
  const vars = name ? VARS_BY_NAME.get(normalizeDentistName(name)) : undefined;
  return vars ? `hsl(var(${vars.textVar}))` : "hsl(var(--muted-foreground))";
}

/** Iniciais do dentista (ex.: "Renata Lyra" → "RL"). */
export function dentistInitials(name: string | undefined): string {
  if (!name) return "";
  const words = name.replace(/^(dra?\.?)\s+/i, "").split(/\s+/).filter((w) => w && !/^(d[aeo]s?|e)$/i.test(w));
  return ((words[0]?.[0] ?? "") + (words[1]?.[0] ?? "")).toUpperCase();
}

export function dentistStyle(name: string | undefined): { backgroundColor: string; color: string } {
  const vars = name ? VARS_BY_NAME.get(normalizeDentistName(name)) : undefined;
  if (!vars) return DEFAULT_STYLE;
  return {
    backgroundColor: `hsl(var(${vars.bgVar}))`,
    color: `hsl(var(${vars.textVar}))`,
  };
}
