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
  name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/^dra?.?s+/, "").replace(/s+/g, " ").trim();

const VARS_BY_NAME = new Map(Object.entries(DENTIST_VARS).map(([name, vars]) => [normalizeDentistName(name), vars]));

export function dentistStyle(name: string | undefined): { backgroundColor: string; color: string } {
  const vars = name ? VARS_BY_NAME.get(normalizeDentistName(name)) : undefined;
  if (!vars) return DEFAULT_STYLE;
  return {
    backgroundColor: `hsl(var(${vars.bgVar}))`,
    color: `hsl(var(${vars.textVar}))`,
  };
}
