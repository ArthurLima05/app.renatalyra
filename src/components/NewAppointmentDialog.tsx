import { useEffect, useState } from "react";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { Button } from "@/components/ui/button";
import { Calendar as CalendarIcon, Search, Timer, UserPlus } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { PhoneInput } from "@/components/ui/phone-input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PatientOrigin } from "@/types";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { useClinic } from "@/contexts/ClinicContext";
import { CategoryPicker } from "@/components/agenda/CategoryPicker";
import { useToast } from "@/hooks/use-toast";
import { TIME_SLOTS, DURATION_OPTIONS, hasFreeSlot } from "@/lib/agenda";
import { dentistStyle } from "@/lib/dentist-colors";
import { cn } from "@/lib/utils";

/** Janela "Novo Agendamento", usada no calendário e no prontuário. */
export function NewAppointmentDialog({
  trigger,
  fixedPatientId,
  open: openProp,
  onOpenChange,
  initial,
}: {
  /** Botão que abre a janela. Sem ele, quem controla é o `open`. */
  trigger?: React.ReactNode;
  /** Quando informado, o paciente já vem preenchido e não pode ser trocado. */
  fixedPatientId?: string;
  /** Controle externo (ex.: clique numa linha de horário do calendário). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Valores já preenchidos ao abrir. */
  initial?: { date?: string; time?: string; professionalId?: string };
}) {
  const { patients, appointments, professionals, myProfessionalId, addAppointment, addPatient, isHoliday } = useClinic();
  const { toast } = useToast();

  const emptyForm = () => ({
    patientId: fixedPatientId ?? "",
    // Dentista logado sempre agenda para si mesmo.
    professionalId: myProfessionalId ?? initial?.professionalId ?? "",
    date: initial?.date ?? "",
    time: initial?.time ?? "",
    duration: 1,
    isEncaixe: false,
    category: "",
  });

  const [openState, setOpenState] = useState(false);
  const isOpen = openProp ?? openState;
  const [searchOpen, setSearchOpen] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formData, setFormData] = useState(emptyForm);

  // Cadastro rápido: paciente que ainda não existe.
  const [patientSearch, setPatientSearch] = useState("");
  const [quickPatient, setQuickPatient] = useState<{ fullName: string; phone: string; birthDate: string; origin: PatientOrigin } | null>(null);
  const [savingPatient, setSavingPatient] = useState(false);
  // Guarda o recém-criado até ele aparecer na lista de pacientes (que atualiza em tempo real).
  const [justCreated, setJustCreated] = useState<{ id: string; fullName: string } | null>(null);

  const selectedPatient =
    patients.find((p) => p.id === formData.patientId) ??
    (justCreated?.id === formData.patientId ? justCreated : undefined);

  const handleCreatePatient = async () => {
    if (!quickPatient || !quickPatient.fullName.trim() || savingPatient) return;
    setSavingPatient(true);
    try {
      const fullName = quickPatient.fullName.trim();
      const id = await addPatient({
        fullName,
        phone: quickPatient.phone,
        birthDate: quickPatient.birthDate ? new Date(quickPatient.birthDate + 'T12:00:00') : undefined,
        origin: quickPatient.origin,
      });
      setJustCreated({ id, fullName });
      setFormData((f) => ({ ...f, patientId: id }));
      setQuickPatient(null);
    } catch {
      // o addPatient já mostra o erro
    } finally {
      setSavingPatient(false);
    }
  };

  const setIsOpen = (open: boolean) => {
    setOpenState(open);
    onOpenChange?.(open);
  };

  // Recomeça do zero sempre que abre, já com o paciente, o dentista e o horário certos.
  useEffect(() => {
    if (isOpen) {
      setFormData(emptyForm());
      setQuickPatient(null);
      setPatientSearch("");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Verifica disponibilidade por dentista — mesmo horário é permitido para dentistas diferentes
  const isSlotAvailable = (date: string, time: string, duration: number, professionalId?: string) =>
    !date || hasFreeSlot(appointments, { date: new Date(date + 'T12:00:00'), time, duration, professionalId });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPatient || !formData.patientId || !formData.professionalId || isSubmitting) return;
    if (formData.date && isHoliday(new Date(formData.date + 'T12:00:00'))) return;
    setIsSubmitting(true);
    try {
      await addAppointment({
        patientId: selectedPatient.id,
        patientName: selectedPatient.fullName,
        professionalId: formData.professionalId,
        date: new Date(formData.date + 'T12:00:00'),
        time: formData.time,
        duration: formData.duration,
        status: "agendado",
        category: formData.category || undefined,
      });
      setIsOpen(false);
      toast({ title: "Agendamento criado" });
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent className="w-[calc(100%-2rem)] max-w-[500px] rounded-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Novo Agendamento</DialogTitle>
          <DialogDescription>Selecione paciente, data, duração e horário.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Paciente */}
          <div>
            <Label>Paciente</Label>
            {fixedPatientId ? (
              <Input value={selectedPatient?.fullName ?? ""} disabled className="bg-muted" />
            ) : quickPatient ? (
            <div className="space-y-3 rounded-lg border p-3">
              <div className="flex items-center gap-2 text-sm font-medium">
                <UserPlus className="h-4 w-4" /> Cadastro rápido de paciente
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Nome completo *</Label>
                <Input
                  autoFocus
                  value={quickPatient.fullName}
                  onChange={(e) => setQuickPatient({ ...quickPatient, fullName: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">WhatsApp <span className="text-muted-foreground font-normal">(recomendado)</span></Label>
                <PhoneInput value={quickPatient.phone} onChange={(v) => setQuickPatient({ ...quickPatient, phone: v })} />
                <p className="text-xs text-muted-foreground">Sem o número, o paciente não recebe lembretes nem confirmação da consulta.</p>
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Data de nascimento</Label>
                <Input
                  type="date"
                  max={format(new Date(), "yyyy-MM-dd")}
                  value={quickPatient.birthDate}
                  onChange={(e) => setQuickPatient({ ...quickPatient, birthDate: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Origem *</Label>
                <Select value={quickPatient.origin} onValueChange={(v: PatientOrigin) => setQuickPatient({ ...quickPatient, origin: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Google Ads">Google Ads</SelectItem>
                    <SelectItem value="Instagram">Instagram</SelectItem>
                    <SelectItem value="Indicação">Indicação</SelectItem>
                    <SelectItem value="Outro">Outro</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setQuickPatient(null)}>Cancelar</Button>
                <Button type="button" size="sm" onClick={handleCreatePatient} disabled={!quickPatient.fullName.trim() || savingPatient}>
                  {savingPatient ? "Cadastrando..." : "Cadastrar paciente"}
                </Button>
              </div>
            </div>
            ) : (
            <Popover open={searchOpen} onOpenChange={setSearchOpen}>
              <PopoverTrigger asChild>
                <Button variant="outline" role="combobox" className="w-full justify-between">
                  {selectedPatient?.fullName || "Selecione um paciente..."}
                  <Search className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-full p-0">
                <Command>
                  <CommandInput placeholder="Buscar paciente..." value={patientSearch} onValueChange={setPatientSearch} />
                  <CommandList>
                    <CommandEmpty className="py-6 text-center text-sm text-muted-foreground">
                      Nenhum paciente encontrado.
                    </CommandEmpty>
                    <CommandGroup>
                      {patients.map((patient) => (
                        <CommandItem key={patient.id} value={patient.fullName}
                          onSelect={() => { setFormData({ ...formData, patientId: patient.id }); setSearchOpen(false); }}>
                          {patient.fullName}
                        </CommandItem>
                      ))}
                    </CommandGroup>
                  </CommandList>
                  {/* Sempre visível embaixo, com ou sem resultados */}
                  {patientSearch.trim() && (
                    <div className="border-t p-1">
                      <button
                        type="button"
                        className="flex w-full items-center gap-2 rounded-sm px-3 py-2 text-left text-sm font-medium text-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                        onClick={() => {
                          setQuickPatient({ fullName: patientSearch.trim(), phone: "", birthDate: "", origin: "Outro" });
                          setSearchOpen(false);
                        }}
                      >
                        <UserPlus className="h-4 w-4 shrink-0" />
                        <span className="truncate">Criar paciente “{patientSearch.trim()}”</span>
                      </button>
                    </div>
                  )}
                </Command>
              </PopoverContent>
            </Popover>
            )}
          </div>

          {/* Dentista */}
          <div className="space-y-2">
            <Label>Dentista</Label>
            {myProfessionalId ? (
              // Dentista vinculado: mostra apenas o próprio nome, sem escolha
              <div className="flex gap-2 flex-wrap">
                {professionals.filter(p => p.id === myProfessionalId).map((pro) => (
                  <span
                    key={pro.id}
                    style={dentistStyle(pro.name)}
                    className="px-3 py-1.5 rounded-full text-sm font-medium border-2 border-current shadow-sm"
                  >
                    {pro.name}
                  </span>
                ))}
              </div>
            ) : (
              // Admin/secretaria: pode escolher qualquer dentista
              <div className="flex gap-2 flex-wrap">
                {professionals.map((pro) => {
                  const selected = formData.professionalId === pro.id;
                  return (
                    <button
                      key={pro.id}
                      type="button"
                      onClick={() => setFormData({ ...formData, professionalId: pro.id, time: "" })}
                      style={dentistStyle(pro.name)}
                      className={cn(
                        "px-3 py-1.5 rounded-full text-sm font-medium transition-all border-2",
                        selected ? "border-current shadow-sm scale-105" : "border-transparent opacity-70 hover:opacity-100",
                      )}
                    >
                      {pro.name}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Etiqueta */}
          <div className="space-y-2">
            <Label>Etiqueta</Label>
            <CategoryPicker value={formData.category || undefined} onChange={(c) => setFormData({ ...formData, category: c ?? "" })} />
          </div>

          {/* Data */}
          <div className="space-y-2">
            <Label>Data da Consulta</Label>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" className={cn("w-full justify-start text-left font-normal", !formData.date && "text-muted-foreground")}>
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {formData.date ? format(new Date(formData.date + 'T12:00:00'), "PPP", { locale: ptBR }) : "Selecione a data"}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar mode="single"
                  selected={formData.date ? new Date(formData.date + 'T12:00:00') : undefined}
                  onSelect={(date) => date && setFormData({ ...formData, date: format(date, "yyyy-MM-dd"), time: "" })}
                  disabled={(date) => date < new Date(new Date().setHours(0, 0, 0, 0)) || !!isHoliday(date)}
                  initialFocus locale={ptBR} className="p-3 pointer-events-auto"
                  modifiers={{ today: new Date(), holiday: (date) => !!isHoliday(date) }}
                  modifiersClassNames={{ today: "bg-gray-500 text-white font-semibold rounded-md", holiday: "text-amber-500 line-through opacity-60" }}
                />
              </PopoverContent>
            </Popover>
            {formData.date && (() => {
              const h = isHoliday(new Date(formData.date + 'T12:00:00'));
              return h ? (
                <p className="text-xs text-amber-600 dark:text-amber-400 flex items-center gap-1.5 mt-1">
                  <span>⚠️</span> Feriado: <strong>{h.name}</strong> — a agenda está fechada neste dia.
                </p>
              ) : null;
            })()}
          </div>

          {/* Duração */}
          {formData.date && (
            <div className="space-y-2">
              <Label className="flex items-center gap-1">
                <Timer className="h-4 w-4" /> Duração do procedimento
              </Label>
              <div className="flex gap-2 flex-wrap">
                {DURATION_OPTIONS.map((o) => (
                  <Button key={o.value} type="button" size="sm"
                    variant={formData.duration === o.value ? "default" : "outline"}
                    onClick={() => setFormData({ ...formData, duration: o.value, time: "" })}
                  >
                    {o.label}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {/* Horários */}
          {formData.date && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label>Horário de Início</Label>
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="encaixe"
                    checked={formData.isEncaixe}
                    onCheckedChange={(checked) => setFormData({ ...formData, isEncaixe: checked === true, time: "" })}
                  />
                  <Label htmlFor="encaixe" className="text-sm font-normal cursor-pointer">Encaixe</Label>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 max-h-[260px] overflow-y-auto p-2 border rounded-lg">
                {TIME_SLOTS.map((slot) => {
                  const available = formData.isEncaixe || isSlotAvailable(formData.date, slot, formData.duration, formData.professionalId);
                  const selected = formData.time === slot;
                  // Oculta slots onde a duração ultrapassaria o fim do dia
                  const startIdx = TIME_SLOTS.indexOf(slot);
                  if (startIdx + formData.duration > TIME_SLOTS.length) return null;
                  return (
                    <Button key={slot} type="button"
                      variant={selected ? "default" : "outline"} size="sm"
                      disabled={!available}
                      onClick={() => setFormData({ ...formData, time: slot })}
                      className={cn(
                        "transition-all",
                        !available && "bg-muted text-muted-foreground border-muted cursor-not-allowed line-through decoration-muted-foreground/60",
                        selected && "ring-2 ring-primary ring-offset-2",
                      )}
                    >
                      {slot}
                    </Button>
                  );
                })}
              </div>
              {!formData.time && <p className="text-xs text-muted-foreground">Selecione um horário disponível</p>}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setIsOpen(false)}>Cancelar</Button>
            <Button type="submit" disabled={isSubmitting || !formData.time || !formData.professionalId || !!(formData.date && isHoliday(new Date(formData.date + 'T12:00:00')))}>
              {isSubmitting ? "Agendando..." : "Agendar"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
