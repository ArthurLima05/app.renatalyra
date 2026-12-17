// Etiquetas da agenda: cada uma tem nome e uma cor "H S L" (matiz, saturação %, luminosidade %).
// As etiquetas ficam no banco (appointment_categories) e são editadas em Configurações → Preferências.
// O fundo e o texto da consulta são derivados da cor, com variáveis de index.css
// (--cat-bg-l, --cat-bg-s, --cat-tx-l, --cat-dot-l-min) que mudam no modo escuro.

export interface AppointmentCategory {
  id: string;
  name: string;
  color: string; // "H S L"
  position: number;
}

/** Cores oferecidas ao criar/editar uma etiqueta. */
export const CATEGORY_PALETTE: { label: string; color: string }[] = [
  { label: 'Vermelho', color: '0 80 55' },
  { label: 'Vermelho-alaranjado', color: '6 86 58' },
  { label: 'Laranja', color: '32 100 50' },
  { label: 'Dourado', color: '43 85 48' },
  { label: 'Amarelo', color: '52 100 50' },
  { label: 'Amarelo-esverdeado', color: '61 100 42' },
  { label: 'Verde', color: '130 55 45' },
  { label: 'Verde-escuro', color: '150 60 30' },
  { label: 'Verde-petróleo', color: '176 78 27' },
  { label: 'Turquesa', color: '180 50 62' },
  { label: 'Azul-claro', color: '200 80 60' },
  { label: 'Azul', color: '240 100 65' },
  { label: 'Lavanda', color: '248 80 80' },
  { label: 'Roxo', color: '275 60 50' },
  { label: 'Magenta', color: '310 100 56' },
  { label: 'Roxo-escuro', color: '302 77 36' },
  { label: 'Rosa-lilás', color: '305 80 81' },
  { label: 'Rosa', color: '336 85 80' },
  { label: 'Vinho', color: '345 60 38' },
  { label: 'Marrom', color: '25 45 40' },
  { label: 'Bege', color: '15 15 67' },
  { label: 'Cinza', color: '220 10 55' },
];

const parse = (color: string) => {
  const [h, s, l] = color.trim().split(/\s+/).map(Number);
  return { h: h || 0, s: Number.isFinite(s) ? s : 50, l: Number.isFinite(l) ? l : 50 };
};

const NEUTRAL = { backgroundColor: 'hsl(var(--muted))', color: 'hsl(var(--muted-foreground))' };

/** Fundo e texto da consulta a partir da cor da etiqueta (sem etiqueta: neutro). */
export function categoryColorStyle(color?: string | null): { backgroundColor: string; color: string } {
  if (!color) return NEUTRAL;
  const { h, s } = parse(color);
  return {
    backgroundColor: `hsl(${h} calc(${Math.min(s, 90)}% * var(--cat-bg-s)) var(--cat-bg-l))`,
    color: `hsl(${h} ${Math.max(Math.min(s, 85), 25)}% var(--cat-tx-l))`,
  };
}

/** Cor forte (bolinha do seletor e da legenda). */
export function categoryColorDot(color?: string | null): string {
  if (!color) return 'hsl(var(--muted-foreground))';
  const { h, s, l } = parse(color);
  return `hsl(${h} ${s}% max(${l}%, var(--cat-dot-l-min)))`;
}
