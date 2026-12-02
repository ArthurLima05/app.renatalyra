import { Check, Circle, Clock } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { ReturnAlert } from '@/types';

const fmtDate = (d: Date) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' });
const fmtTime = (d: Date) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });

type StepState = 'done' | 'next' | 'future';

interface Step {
  key: string;
  label: string;
  state: StepState;
  detail?: string;
}

/**
 * Etapas do ciclo de lembretes de retorno: 1º aviso → 2º aviso → lembrete mensal
 * (repete todo mês até a paciente agendar). Mostra o que já foi enviado e a data exata do próximo.
 */
export function buildReturnAlertSteps(alert: ReturnAlert, now = new Date()): Step[] {
  const attempts = alert.attemptsSent ?? (alert.whatsappSent ? 1 : 0);
  const sends = alert.sends ?? [];
  const sentAt = (stage: number) => sends.find((s) => s.stage === stage)?.sentAt;
  const monthlySends = sends.filter((s) => s.stage >= 3).sort((a, b) => a.sentAt.getTime() - b.sentAt.getTime());
  const lastMonthly = monthlySends[monthlySends.length - 1];
  // Conta só os lembretes mensais registrados no histórico (os alertas antigos, anteriores
  // ao ciclo novo, não têm esse registro e começam do zero).
  const monthlyCount = monthlySends.length;

  const next = alert.nextSendAt;
  const nextText = next
    ? next.getTime() <= now.getTime()
      ? 'na próxima rodada de envios'
      : `${fmtDate(next)} às ${fmtTime(next)}`
    : undefined;

  const steps: Step[] = [];

  // 1º aviso
  if (attempts >= 1) {
    const d = sentAt(1) ?? (attempts === 1 ? alert.lastSentAt : undefined) ?? alert.whatsappSentAt;
    steps.push({ key: 's1', label: 'Primeiro aviso', state: 'done', detail: d ? `enviado em ${fmtDate(d)}` : 'enviado' });
  } else {
    steps.push({ key: 's1', label: 'Primeiro aviso', state: 'next', detail: nextText });
  }

  // 2º aviso
  if (attempts >= 2) {
    const d = sentAt(2) ?? (attempts === 2 ? alert.lastSentAt : undefined);
    steps.push({ key: 's2', label: 'Segundo aviso', state: 'done', detail: d ? `enviado em ${fmtDate(d)}` : 'enviado' });
  } else if (attempts === 1) {
    steps.push({ key: 's2', label: 'Segundo aviso', state: 'next', detail: nextText });
  } else {
    steps.push({ key: 's2', label: 'Segundo aviso', state: 'future', detail: '7 dias depois do primeiro' });
  }

  // Lembrete mensal (repete até agendar)
  if (attempts >= 2) {
    const last = lastMonthly?.sentAt;
    steps.push({
      key: 's3',
      label: monthlyCount > 0 ? `Lembrete mensal (${monthlyCount} enviado${monthlyCount !== 1 ? 's' : ''})` : 'Lembrete mensal',
      state: 'next',
      detail: [last ? `último em ${fmtDate(last)}` : null, nextText ? `próximo: ${nextText}` : null].filter(Boolean).join(' · '),
    });
  } else {
    steps.push({ key: 's3', label: 'Lembrete mensal', state: 'future', detail: 'todo mês, até agendar' });
  }

  return steps;
}

export function ReturnAlertTimeline({ alert }: { alert: ReturnAlert }) {
  const steps = buildReturnAlertSteps(alert);

  return (
    <ol className="space-y-1.5">
      {steps.map((step) => (
        <li key={step.key} className="flex items-start gap-2">
          <span
            className={cn(
              'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
              step.state === 'done' && 'border-emerald-600 bg-emerald-600 text-white',
              step.state === 'next' && 'border-primary text-primary',
              step.state === 'future' && 'border-muted-foreground/40 text-muted-foreground/40',
            )}
          >
            {step.state === 'done' && <Check className="h-2.5 w-2.5" />}
            {step.state === 'next' && <Clock className="h-2.5 w-2.5" />}
            {step.state === 'future' && <Circle className="h-1.5 w-1.5" />}
          </span>
          <div className="min-w-0">
            <p
              className={cn(
                'text-xs leading-tight',
                step.state === 'future' ? 'text-muted-foreground' : 'font-medium',
              )}
            >
              {step.label}
            </p>
            {step.detail && (
              <p className={cn('text-[11px] leading-tight', step.state === 'next' ? 'text-primary' : 'text-muted-foreground')}>
                {step.detail}
              </p>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}
