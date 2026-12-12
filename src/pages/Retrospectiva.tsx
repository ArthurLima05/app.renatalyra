import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { animate, AnimatePresence, motion } from 'framer-motion';
import { Eye, EyeOff, X } from 'lucide-react';
import { useClinic } from '@/contexts/ClinicContext';
import { useUserRole } from '@/hooks/useUserRole';
import logoBranca from '@/assets/DarkLogo.svg';
import simboloDourado from '@/assets/SimboloDourado.svg';
import fotoRenata from '@/assets/retrospectiva/renata.webp';
import fotoRecepcao from '@/assets/retrospectiva/recepcao.webp';
import fotoSala from '@/assets/retrospectiva/sala.webp';
import fotoPaciente from '@/assets/retrospectiva/paciente.jpg';
import fotoEquipe2 from '@/assets/retrospectiva/equipe2.jpg';
import fotoExtra from '@/assets/retrospectiva/extra.jpg';
import fotoVermelho from '@/assets/retrospectiva/vermelho.jpg';
import fotoAgenda from '@/assets/retrospectiva/agenda.jpg';
import fotoPretoBranco from '@/assets/retrospectiva/bw.jpg';
import fotoLume from '@/assets/retrospectiva/fotolume.png';

const YEAR = 2026;
const MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const WEEKDAYS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
const GOLD = '#E3C58A';
const SERIF = "'Playfair Display', 'Cormorant Garamond', Georgia, 'Times New Roman', serif";
const SLIDE_SECONDS = 7;

const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;
const titleCase = (s: string) =>
  s.toLowerCase().replace(/(^|\s)(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
const stripAccents = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');

function topBy<T>(map: Map<T, number>, n: number): [T, number][] {
  return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
}

/* ───────── pecinhas visuais ───────── */

function Counter({ value, format = (n: number) => Math.round(n).toLocaleString('pt-BR') }: { value: number; format?: (n: number) => string }) {
  const [text, setText] = useState(format(0));
  useEffect(() => {
    const controls = animate(0, value, { duration: 2, ease: 'easeOut', onUpdate: (v) => setText(format(v)) });
    return () => controls.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return <>{text}</>;
}

/** Entrada suave: cada bloco sobe e aparece, um depois do outro */
const Rise = ({ children, delay = 0, className = '' }: { children: React.ReactNode; delay?: number; className?: string }) => (
  <motion.div
    initial={{ opacity: 0, y: 28 }}
    animate={{ opacity: 1, y: 0 }}
    transition={{ delay, duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
    className={className}
  >
    {children}
  </motion.div>
);

const Kicker = ({ children, delay = 0.1 }: { children: React.ReactNode; delay?: number }) => (
  <Rise delay={delay}>
    <div className="flex items-center justify-center gap-3">
      <span className="h-px w-8" style={{ background: GOLD }} />
      <p className="text-[11px] sm:text-xs uppercase tracking-[0.35em] font-medium" style={{ color: GOLD }}>{children}</p>
      <span className="h-px w-8" style={{ background: GOLD }} />
    </div>
  </Rise>
);

const Big = ({ children, size = 'clamp(5rem, 24vw, 11rem)' }: { children: React.ReactNode; size?: string }) => (
  <Rise delay={0.25}>
    <div
      className="leading-none"
      style={{ fontFamily: SERIF, fontWeight: 600, fontSize: size, color: '#fff', textShadow: '0 4px 40px rgba(0,0,0,.45)' }}
    >
      {children}
    </div>
  </Rise>
);

const Line = ({ children, delay = 0.5 }: { children: React.ReactNode; delay?: number }) => (
  <Rise delay={delay}>
    <p className="text-lg sm:text-xl text-white/90 max-w-md leading-relaxed" style={{ textShadow: '0 2px 16px rgba(0,0,0,.6)' }}>
      {children}
    </p>
  </Rise>
);

/** Cartão de vidro para dar leitura sobre as fotos */
const Glass = ({ children, className = '' }: { children: React.ReactNode; className?: string }) => (
  <div className={`rounded-2xl border border-white/15 bg-black/35 backdrop-blur-md ${className}`}>{children}</div>
);

/** Número do dinheiro com o olhinho ao lado para esconder (bom para tirar print e postar) */
const MoneyEye = ({ hidden, onToggle, size = 'md' }: { hidden: boolean; onToggle: () => void; size?: 'md' | 'sm' }) => (
  <button
    onClick={onToggle}
    onPointerDown={(e) => e.stopPropagation()}
    aria-label={hidden ? 'Mostrar valores' : 'Esconder valores'}
    title={hidden ? 'Mostrar valores' : 'Esconder valores'}
    className={`pointer-events-auto shrink-0 rounded-full bg-white/10 hover:bg-white/20 border border-white/20 backdrop-blur transition ${size === 'md' ? 'p-3' : 'p-1.5'}`}
  >
    {hidden ? <EyeOff className={size === 'md' ? 'h-6 w-6' : 'h-4 w-4'} /> : <Eye className={size === 'md' ? 'h-6 w-6' : 'h-4 w-4'} />}
  </button>
);

/** Selo "Feito por Lume" (a imagem tem margem em volta, então é recortada) */
const LumeMark = ({ width = 'w-40' }: { width?: string }) => (
  <div className="flex flex-col items-center gap-1">
    <span className="text-[10px] uppercase tracking-[0.3em] text-white/60">Feito por</span>
    <div className={`relative overflow-hidden ${width}`} style={{ aspectRatio: '1040 / 360' }}>
      <img
        src={fotoLume}
        alt="Lume"
        draggable={false}
        className="absolute max-w-none"
        style={{ width: '103.85%', left: '-1.92%', top: '-127.8%' }}
      />
    </div>
  </div>
);

type Slide = {
  key: string;
  /** sem foto = fundo escuro com o símbolo dourado */
  photo?: string;
  /** posição do enquadramento da foto (object-position) */
  pos?: string;
  /** quanto escurecer a foto (0 a 1) */
  dim?: number;
  seconds?: number;
  /** 'end' empurra o conteúdo para baixo (deixa o rosto da foto livre) */
  align?: 'center' | 'end';
  node: React.ReactNode;
};

/* ───────── página ───────── */

const Retrospectiva = () => {
  const { appointments, patients, professionals, sessions, transactions } = useClinic();
  const { isAdmin } = useUserRole();
  const navigate = useNavigate();
  const [index, setIndex] = useState(0);
  const [progress, setProgress] = useState(0);
  const pausedRef = useRef(false);
  const [paused, setPaused] = useState(false);
  const [hideMoney, setHideMoney] = useState(false);

  const stats = useMemo(() => {
    const done = appointments.filter((a) => a.status === 'realizado' && !a.deletedAt);
    const inYear = done.filter((a) => a.date.getFullYear() === YEAR);
    const lastYear = done.filter((a) => a.date.getFullYear() === YEAR - 1).length;

    // Primeira consulta de cada paciente (o cadastro foi importado, então a data de criação não serve)
    const firstVisit = new Map<string, Date>();
    for (const a of done) {
      const cur = firstVisit.get(a.patientId);
      if (!cur || a.date < cur) firstVisit.set(a.patientId, a.date);
    }
    const attended = new Set(inYear.map((a) => a.patientId));
    const newPatients = [...attended].filter((id) => firstVisit.get(id)?.getFullYear() === YEAR).length;

    const patientName = new Map(patients.map((p) => [p.id, p.fullName]));
    const visitsByPatient = new Map<string, number>();
    inYear.forEach((a) => visitsByPatient.set(a.patientId, (visitsByPatient.get(a.patientId) ?? 0) + 1));
    const loyal = topBy(visitsByPatient, 3).map(([id, n]) => ({ name: patientName.get(id) ?? 'Paciente', count: n }));

    let oldest: { name: string; since: number } | null = null;
    for (const id of attended) {
      const d = firstVisit.get(id);
      if (d && (!oldest || d.getFullYear() < oldest.since)) oldest = { name: patientName.get(id) ?? 'Paciente', since: d.getFullYear() };
    }

    // Tratamentos (nomes escritos de formas diferentes são juntados)
    const procs = new Map<string, number>();
    sessions
      .filter((s) => s.status === 'realizado' && s.date.getFullYear() === YEAR)
      .forEach((s) => {
        (s.procedure ?? '')
          .split('+')
          .map((p) => stripAccents(p).trim().toUpperCase())
          .filter(Boolean)
          .forEach((p) => procs.set(p, (procs.get(p) ?? 0) + 1));
      });
    const allProcNames = sessions.map((s) => s.procedure ?? '').flatMap((s) => s.split('+')).map((s) => s.trim());
    const topProcs = topBy(procs, 3).map(([name, n]) => ({
      name: titleCase(allProcNames.find((s) => stripAccents(s).toUpperCase() === name) ?? name),
      count: n,
    }));

    const byMonth = Array<number>(12).fill(0);
    inYear.forEach((a) => byMonth[a.date.getMonth()]++);
    const bestMonth = byMonth.indexOf(Math.max(...byMonth));

    const byDay = new Map<string, number>();
    inYear.forEach((a) => {
      const k = a.date.toISOString().slice(0, 10);
      byDay.set(k, (byDay.get(k) ?? 0) + 1);
    });
    const busiestDay = topBy(byDay, 1)[0];
    const byHour = new Map<string, number>();
    inYear.forEach((a) => a.time && byHour.set(a.time.slice(0, 2), (byHour.get(a.time.slice(0, 2)) ?? 0) + 1));
    const topHour = topBy(byHour, 1)[0];
    const byWeekday = new Map<number, number>();
    inYear.forEach((a) => byWeekday.set(a.date.getDay(), (byWeekday.get(a.date.getDay()) ?? 0) + 1));
    const topWeekday = topBy(byWeekday, 1)[0];

    const byProf = new Map<string, number>();
    inYear.forEach((a) => byProf.set(a.professionalId, (byProf.get(a.professionalId) ?? 0) + 1));
    const team = topBy(byProf, 10).map(([id, n]) => ({
      name: titleCase(professionals.find((p) => p.id === id)?.name ?? 'Profissional'),
      count: n,
    }));

    const yearAll = appointments.filter((a) => !a.deletedAt && a.date.getFullYear() === YEAR);
    const missed = yearAll.filter((a) => a.status === 'falta').length;
    const canceled = yearAll.filter((a) => a.status === 'cancelado').length;
    const attendance = inYear.length + missed > 0 ? Math.round((inYear.length / (inYear.length + missed)) * 100) : 0;

    const income = transactions.filter((t) => t.type === 'entrada' && t.date.getFullYear() === YEAR);
    const total = income.reduce((s, t) => s + t.amount, 0);
    const incomeByMonth = Array<number>(12).fill(0);
    income.forEach((t) => (incomeByMonth[t.date.getMonth()] += t.amount));
    const payers = new Set(income.map((t) => t.patientId).filter(Boolean)).size;

    return {
      total: inYear.length, lastYear, attended: attended.size, newPatients, loyal, oldest,
      topProcs, byMonth, bestMonth, busiestDay, topHour, topWeekday, team,
      missed, canceled, attendance,
      finance: { total, bestMonth: incomeByMonth.indexOf(Math.max(...incomeByMonth)), ticket: payers ? total / payers : 0 },
    };
  }, [appointments, patients, professionals, sessions, transactions]);

  const slides = useMemo(() => {
    const s = stats;
    const list: Slide[] = [];

    list.push({
      key: 'abertura',
      photo: fotoVermelho,
      pos: 'center 28%',
      dim: 0.55,
      seconds: 6,
      node: (
        <>
          <Rise delay={0.1}><img src={simboloDourado} alt="" className="h-20 sm:h-24 mx-auto drop-shadow-lg" /></Rise>
          <Kicker delay={0.3}>Retrospectiva</Kicker>
          <Big size="clamp(6rem, 28vw, 13rem)">{YEAR}</Big>
          <Line delay={0.8}>Um ano de sorrisos. Vem ver como foi.</Line>
          <Rise delay={1.2} className="mt-4"><LumeMark width="w-24" /></Rise>
        </>
      ),
    });

    list.push({
      key: 'total',
      photo: fotoSala,
      pos: 'center 55%',
      dim: 0.62,
      node: (
        <>
          <Kicker>Em {YEAR} fizemos</Kicker>
          <Big><Counter value={s.total} /></Big>
          <Line>consultas realizadas.</Line>
          {s.total > s.lastYear && s.lastYear > 0 && (
            <Rise delay={0.9}>
              <Glass className="px-5 py-2 text-base" >
                <span style={{ color: GOLD }}>+{Math.round(((s.total - s.lastYear) / s.lastYear) * 100)}%</span>
                <span className="text-white/80"> que em {YEAR - 1}</span>
              </Glass>
            </Rise>
          )}
        </>
      ),
    });

    list.push({
      key: 'pacientes',
      photo: fotoPaciente,
      pos: '42% center',
      dim: 0.62,
      node: (
        <>
          <Kicker>Pacientes</Kicker>
          <Big><Counter value={s.newPatients} /></Big>
          <Line>
            pacientes novos chegaram à clínica, entre os <b style={{ color: GOLD }}>{s.attended.toLocaleString('pt-BR')}</b> que atendemos no ano.
          </Line>
          {s.oldest && s.oldest.since < YEAR && (
            <Rise delay={0.9}>
              <Glass className="px-5 py-3 text-sm sm:text-base text-white/85 max-w-sm">
                O paciente mais antigo que continua com a gente é <b style={{ color: GOLD }}>{firstName(s.oldest.name)}</b>, desde {s.oldest.since}.
              </Glass>
            </Rise>
          )}
        </>
      ),
    });

    if (s.loyal.length) {
      list.push({
        key: 'fieis',
        photo: fotoRecepcao,
        pos: 'center 40%',
        dim: 0.68,
        node: (
          <>
            <Kicker>Os mais fiéis</Kicker>
            <Rise delay={0.2}>
              <p className="text-2xl sm:text-3xl text-white" style={{ fontFamily: SERIF }}>Gente que não perde uma consulta</p>
            </Rise>
            <div className="w-full max-w-sm space-y-3">
              {s.loyal.map((p, i) => (
                <Rise key={p.name + i} delay={0.6 + i * 0.4}>
                  <Glass className="flex items-center gap-4 px-5 py-3 text-left">
                    <span className="text-5xl leading-none" style={{ fontFamily: SERIF, color: GOLD }}>{i + 1}</span>
                    <div>
                      <p className="text-lg font-semibold">{titleCase(p.name)}</p>
                      <p className="text-white/70 text-sm">{p.count} consultas no ano</p>
                    </div>
                  </Glass>
                </Rise>
              ))}
            </div>
          </>
        ),
      });
    }

    if (s.topProcs.length) {
      const heights = [100, 78, 60];
      const order = s.topProcs.length === 3 ? [1, 0, 2] : s.topProcs.map((_, i) => i);
      list.push({
        key: 'tratamentos',
        photo: fotoExtra,
        pos: 'center 30%',
        dim: 0.72,
        node: (
          <>
            <Kicker>Os tratamentos do ano</Kicker>
            <div className="flex items-end justify-center gap-3 h-64 w-full max-w-md">
              {order.map((i) => {
                const p = s.topProcs[i];
                return (
                  <div key={p.name} className="flex flex-col items-center justify-end flex-1 h-full">
                    <Rise delay={1.1 + (2 - i) * 0.3}>
                      <p className="text-sm font-semibold mb-0.5 text-center leading-tight">{p.name}</p>
                      <p className="text-xs text-white/70 mb-2">{p.count}x</p>
                    </Rise>
                    <motion.div
                      initial={{ height: 0 }}
                      animate={{ height: `${heights[i] * 0.62}%` }}
                      transition={{ delay: 0.3 + (2 - i) * 0.3, duration: 0.9, ease: 'easeOut' }}
                      className="w-full rounded-t-xl flex items-start justify-center pt-2 text-3xl text-black/70"
                      style={{ background: `linear-gradient(180deg, ${GOLD}, #b8975a)`, fontFamily: SERIF, fontWeight: 700 }}
                    >
                      {i + 1}
                    </motion.div>
                  </div>
                );
              })}
            </div>
          </>
        ),
      });
    }

    const maxMonth = Math.max(...s.byMonth, 1);
    list.push({
      key: 'ritmo',
      photo: fotoAgenda,
      pos: 'center 30%',
      dim: 0.78,
      node: (
        <>
          <Kicker>O ritmo do ano</Kicker>
          <Glass className="p-5 w-full max-w-md">
            <div className="flex items-end gap-1.5 h-48">
              {s.byMonth.map((n, m) => (
                <div key={m} className="flex-1 flex flex-col items-center justify-end h-full gap-1">
                  <motion.div
                    initial={{ height: 0 }}
                    animate={{ height: `${(n / maxMonth) * 100}%` }}
                    transition={{ delay: 0.3 + m * 0.08, duration: 0.7, ease: 'easeOut' }}
                    className="w-full rounded-t"
                    style={{ background: m === s.bestMonth ? GOLD : 'rgba(255,255,255,0.28)' }}
                  />
                  <span className="text-[10px] text-white/70">{MONTHS[m]}</span>
                </div>
              ))}
            </div>
          </Glass>
          <Line delay={1.3}>
            O melhor mês foi <b style={{ color: GOLD }}>{MONTHS[s.bestMonth]}</b>, com {s.byMonth[s.bestMonth]} consultas.
          </Line>
        </>
      ),
    });

    if (s.busiestDay || s.topHour || s.topWeekday) {
      list.push({
        key: 'curiosidades',
        node: (
          <>
            <Kicker>Curiosidades</Kicker>
            <div className="space-y-4 w-full max-w-sm">
              {s.busiestDay && (
                <Rise delay={0.4}>
                  <Glass className="px-5 py-4">
                    <p className="text-white/70 text-xs uppercase tracking-widest">O dia mais movimentado</p>
                    <p className="text-4xl mt-1" style={{ fontFamily: SERIF, color: GOLD }}>{s.busiestDay[0].split('-').reverse().join('/')}</p>
                    <p className="text-white/80 text-sm">{s.busiestDay[1]} consultas em um único dia</p>
                  </Glass>
                </Rise>
              )}
              {s.topHour && (
                <Rise delay={0.9}>
                  <Glass className="px-5 py-4">
                    <p className="text-white/70 text-xs uppercase tracking-widest">O horário campeão</p>
                    <p className="text-4xl mt-1" style={{ fontFamily: SERIF, color: GOLD }}>{s.topHour[0]}h</p>
                  </Glass>
                </Rise>
              )}
              {s.topWeekday && (
                <Rise delay={1.4}>
                  <Glass className="px-5 py-4">
                    <p className="text-white/70 text-xs uppercase tracking-widest">O dia da semana mais cheio</p>
                    <p className="text-4xl mt-1 capitalize" style={{ fontFamily: SERIF, color: GOLD }}>{WEEKDAYS[s.topWeekday[0]]}</p>
                  </Glass>
                </Rise>
              )}
            </div>
          </>
        ),
      });
    }

    if (s.team.length) {
      list.push({
        key: 'equipe',
        photo: fotoEquipe2,
        pos: 'center 25%',
        dim: 0.7,
        node: (
          <>
            <Kicker>A equipe</Kicker>
            <Rise delay={0.2}>
              <p className="text-2xl sm:text-3xl text-white" style={{ fontFamily: SERIF }}>Quem faz isso acontecer</p>
            </Rise>
            <div className="w-full max-w-sm space-y-3">
              {s.team.map((p, i) => (
                <Rise key={p.name} delay={0.6 + i * 0.3}>
                  <Glass className="flex items-baseline justify-between px-5 py-3">
                    <span className="text-lg font-semibold">{p.name}</span>
                    <span className="text-3xl" style={{ color: GOLD, fontFamily: SERIF }}>{p.count}</span>
                  </Glass>
                </Rise>
              ))}
            </div>
            <Line delay={1.8}>consultas realizadas por cada profissional.</Line>
          </>
        ),
      });
    }

    list.push({
      key: 'comparecimento',
      photo: fotoRenata,
      pos: 'center 25%',
      dim: 0.68,
      node: (
        <>
          <Kicker>Comparecimento</Kicker>
          <Big><Counter value={s.attendance} format={(n) => `${Math.round(n)}%`} /></Big>
          <Line>dos pacientes agendados vieram à consulta.</Line>
          <Rise delay={0.9}>
            <Glass className="px-5 py-2 text-sm text-white/80">{s.missed} faltas e {s.canceled} cancelamentos no ano</Glass>
          </Rise>
        </>
      ),
    });

    if (isAdmin) {
      list.push({
        key: 'financeiro',
        node: (
          <>
            <Kicker>Financeiro</Kicker>
            <div className="flex items-center justify-center gap-4">
              <Big size="clamp(3rem, 14vw, 6.5rem)">{hideMoney ? 'R$ ••••••' : <Counter value={s.finance.total} format={(n) => brl(n)} />}</Big>
              <Rise delay={0.6}><MoneyEye hidden={hideMoney} onToggle={() => setHideMoney((v) => !v)} /></Rise>
            </div>
            <Line>entraram no caixa em {YEAR}.</Line>
            <Rise delay={0.9}>
              <Glass className="px-5 py-3 text-sm sm:text-base text-white/85">
                Melhor mês: <b style={{ color: GOLD }}>{MONTHS[s.finance.bestMonth]}</b>
                <span className="mx-2 text-white/30">|</span>
                Ticket médio: <b style={{ color: GOLD }}>{hideMoney ? 'R$ •••' : brl(s.finance.ticket)}</b>
              </Glass>
            </Rise>
          </>
        ),
      });
    }

    const columns = [
      { value: s.attended.toLocaleString('pt-BR'), label: 'pacientes atendidos' },
      { value: s.newPatients.toLocaleString('pt-BR'), label: 'pacientes novos' },
      { value: s.attendance + '%', label: 'comparecimento' },
    ];
    const rows: { label: string; value: React.ReactNode }[] = [
      { label: 'Melhor mês', value: <>{MONTHS[s.bestMonth]} <span className="text-white/55 text-sm">· {s.byMonth[s.bestMonth]} consultas</span></> },
      ...(s.topProcs[0] ? [{ label: 'Tratamento mais feito', value: <>{s.topProcs[0].name} <span className="text-white/55 text-sm">· {s.topProcs[0].count}x</span></> }] : []),
      ...(isAdmin ? [{
        label: 'Faturamento',
        value: (
          <span className="inline-flex items-center gap-2">
            {hideMoney ? 'R$ ••••••' : brl(s.finance.total)}
            <MoneyEye hidden={hideMoney} onToggle={() => setHideMoney((v) => !v)} size="sm" />
          </span>
        ),
      }] : []),
    ];
    list.push({
      key: 'resumo',
      photo: fotoPretoBranco,
      pos: 'center 25%',
      dim: 0.5,
      align: 'end',
      node: (
        <>
          <Kicker delay={0.25}>{YEAR} em resumo</Kicker>

          <Rise delay={0.4}>
            <div className="text-center">
              <div className="leading-none" style={{ fontFamily: SERIF, fontWeight: 600, fontSize: 'clamp(4rem, 17vw, 6.5rem)', color: GOLD, textShadow: '0 4px 40px rgba(0,0,0,.5)' }}>
                {s.total.toLocaleString('pt-BR')}
              </div>
              <p className="mt-2 text-xs uppercase tracking-[0.35em] text-white/85">consultas realizadas</p>
            </div>
          </Rise>

          <Rise delay={0.8} className="w-full max-w-md">
            <div className="h-px w-full" style={{ background: 'linear-gradient(90deg, transparent, rgba(227,197,138,.7), transparent)' }} />
            <div className="grid grid-cols-3 py-4">
              {columns.map((c, i) => (
                <div key={c.label} className={i > 0 ? 'border-l border-white/20' : ''}>
                  <p className="text-3xl text-white leading-none" style={{ fontFamily: SERIF, fontWeight: 600 }}>{c.value}</p>
                  <p className="mt-1.5 text-[10px] uppercase tracking-[0.2em] text-white/65">{c.label}</p>
                </div>
              ))}
            </div>
            <div className="h-px w-full" style={{ background: 'linear-gradient(90deg, transparent, rgba(227,197,138,.7), transparent)' }} />
          </Rise>

          <Rise delay={1.2} className="w-full max-w-md">
            <div className="space-y-2.5 text-left">
              {rows.map((r) => (
                <div key={r.label} className="flex items-baseline gap-3">
                  <span className="text-[11px] uppercase tracking-[0.2em] text-white/65 shrink-0">{r.label}</span>
                  <span className="flex-1 border-b border-dotted border-white/25 translate-y-[-3px]" />
                  <span className="text-xl text-white text-right" style={{ fontFamily: SERIF, fontWeight: 600 }}>{r.value}</span>
                </div>
              ))}
            </div>
          </Rise>

          <Rise delay={1.6} className="mt-5"><LumeMark width="w-24" /></Rise>
        </>
      ),
    });
    return list;
  }, [stats, isAdmin, hideMoney]);

  const last = slides.length - 1;
  const next = useCallback(() => setIndex((i) => Math.min(i + 1, last)), [last]);
  const prev = useCallback(() => setIndex((i) => Math.max(i - 1, 0)), []);
  const close = useCallback(() => navigate('/dashboard'), [navigate]);

  // Zera o cronômetro ao trocar de tela
  useEffect(() => setProgress(0), [index]);

  // Cronômetro: cada tela dura alguns segundos e passa sozinha
  useEffect(() => {
    let raf = 0;
    let prevTs = performance.now();
    const seconds = slides[index]?.seconds ?? SLIDE_SECONDS;
    const tick = (ts: number) => {
      const dt = ts - prevTs;
      prevTs = ts;
      if (!pausedRef.current && !document.hidden) {
        setProgress((p) => {
          const np = Math.min(p + dt / (seconds * 1000), 1);
          return np;
        });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [index, slides]);

  useEffect(() => {
    if (progress >= 1 && index < last) next();
  }, [progress, index, last, next]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') prev();
      else if (e.key === ' ') {
        pausedRef.current = !pausedRef.current;
        setPaused(pausedRef.current);
      } else if (e.key === 'Escape') close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, prev, close]);

  // Segurar o dedo/mouse pausa; toque rápido avança ou volta
  const pressStart = useRef(0);
  const onDown = () => {
    pressStart.current = Date.now();
    pausedRef.current = true;
    setPaused(true);
  };
  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    pausedRef.current = false;
    setPaused(false);
    if (Date.now() - pressStart.current < 250) {
      const rect = e.currentTarget.getBoundingClientRect();
      if (e.clientX - rect.left < rect.width / 3) prev();
      else next();
    }
  };

  const slide = slides[index];

  return (
    <div className="fixed inset-0 z-[100] overflow-hidden select-none text-white" style={{ background: '#0e0b07' }}>
      {/* Foto de fundo com zoom lento */}
      <AnimatePresence mode="sync">
        <motion.div
          key={slide.key}
          className="absolute inset-0"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.8 }}
        >
          {slide.photo ? (
          <motion.img
            src={slide.photo}
            alt=""
            draggable={false}
            className="absolute inset-0 h-full w-full object-cover"
            style={{ objectPosition: slide.pos ?? 'center' }}
            initial={{ scale: 1.02 }}
            animate={{ scale: 1.14 }}
            transition={{ duration: (slide.seconds ?? SLIDE_SECONDS) + 2, ease: 'linear' }}
          />
          ) : (
            <>
              <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse at 50% 30%, #3a2e1a 0%, #17120b 60%, #0e0b07 100%)' }} />
              <motion.img
                src={simboloDourado}
                alt=""
                draggable={false}
                className="absolute left-1/2 top-1/2 h-[120%] w-auto -translate-x-1/2 -translate-y-1/2 opacity-[0.07]"
                initial={{ scale: 1, rotate: -4 }}
                animate={{ scale: 1.12, rotate: 4 }}
                transition={{ duration: (slide.seconds ?? SLIDE_SECONDS) + 2, ease: 'linear' }}
              />
            </>
          )}
          {slide.photo && <div className="absolute inset-0" style={{ background: `rgba(14,11,7,${slide.dim ?? 0.6})` }} />}
          <div
            className="absolute inset-0"
            style={{ background: 'linear-gradient(180deg, rgba(14,11,7,.85) 0%, rgba(14,11,7,0) 28%, rgba(14,11,7,0) 60%, rgba(14,11,7,.9) 100%)' }}
          />
        </motion.div>
      </AnimatePresence>

      {/* Barras de tempo */}
      <div className="absolute top-0 inset-x-0 flex gap-1 p-3 z-30">
        {slides.map((s, i) => (
          <div key={s.key} className="h-[3px] flex-1 rounded-full bg-white/25 overflow-hidden">
            <div
              className="h-full rounded-full"
              style={{ width: i < index ? '100%' : i === index ? `${progress * 100}%` : '0%', background: GOLD }}
            />
          </div>
        ))}
      </div>

      {/* Logo + fechar */}
      <div className="absolute top-7 inset-x-0 z-30 flex items-center justify-between px-4 pointer-events-none">
        <img src={logoBranca} alt="Renata Lyra" className="h-7 sm:h-8 opacity-90" draggable={false} />
        <div className="pointer-events-auto flex items-center gap-2">
        <button
          onClick={close}
          aria-label="Fechar"
          className="p-2 rounded-full bg-black/30 backdrop-blur hover:bg-black/50"
        >
          <X className="h-5 w-5" />
        </button>
        </div>
      </div>

      {/* Área de toque (fica atrás do botão de fechar) */}
      <div className="absolute inset-0 z-10 cursor-pointer" onPointerDown={onDown} onPointerUp={onUp} onPointerLeave={() => { pausedRef.current = false; setPaused(false); }} />

      {/* Conteúdo */}
      <AnimatePresence mode="wait">
        <motion.div
          key={slide.key}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          className={`absolute inset-0 z-20 flex flex-col items-center ${slide.align === 'end' ? 'justify-end gap-3 pb-3' : 'justify-center gap-4 sm:gap-6 pb-12'} px-6 pt-16 text-center pointer-events-none`}
        >
          {slide.node}
        </motion.div>
      </AnimatePresence>

      {/* Rodapé */}
      {index < last && <div className="absolute bottom-4 inset-x-0 z-30 text-center text-[10px] uppercase tracking-[0.3em] text-white/50 pointer-events-none">
        {paused ? 'Pausado' : `Retrospectiva ${YEAR}`}
      </div>}
    </div>
  );
};

export default Retrospectiva;
