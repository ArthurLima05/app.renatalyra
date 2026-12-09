import { Appointment } from "@/types";

/** Grade da agenda: de 30 em 30 minutos, das 8h às 18h. */
export const TIME_SLOTS: string[] = [];
for (let h = 8; h <= 18; h++) {
  TIME_SLOTS.push(`${String(h).padStart(2, "0")}:00`);
  if (h < 18) TIME_SLOTS.push(`${String(h).padStart(2, "0")}:30`);
}

/** `value` é a quantidade de blocos de 30 minutos. */
export const DURATION_OPTIONS = [
  { value: 1, label: "30 min" },
  { value: 2, label: "1h" },
  { value: 3, label: "1h30" },
  { value: 4, label: "2h" },
  { value: 5, label: "2h30" },
  { value: 6, label: "3h" },
];

// Verifica sobreposição considerando duração
export function slotsOverlap(aStart: number, aDuration: number, bStart: number, bDuration: number) {
  return aStart < bStart + bDuration && aStart + aDuration > bStart;
}

/** Diz se a consulta inteira cabe a partir de `time`, sem bater em outra do mesmo dentista. */
export function hasFreeSlot(
  appointments: Appointment[],
  { date, time, duration, professionalId, excludeId }: {
    date: Date; time: string; duration: number; professionalId?: string; excludeId?: string;
  },
) {
  const start = TIME_SLOTS.indexOf(time);
  if (start === -1 || start + duration > TIME_SLOTS.length) return false;
  const day = date.toDateString();
  return !appointments.some((a) => {
    if (a.id === excludeId || a.status === "cancelado") return false;
    if (professionalId && a.professionalId !== professionalId) return false;
    if (new Date(a.date).toDateString() !== day) return false;
    const aStart = TIME_SLOTS.indexOf(a.time);
    return aStart !== -1 && slotsOverlap(start, duration, aStart, a.duration ?? 1);
  });
}
