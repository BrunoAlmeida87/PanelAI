// Aba Calendário (Tarefas → Calendário): o mês com compromissos, aniversários e tarefas da
// casa; criar, editar e apagar compromissos e aniversários; ligar agendas do Google
// (aparecem no calendário da tela e-ink). Regras em src/models/calendar.js.

import { useMemo, useState } from 'preact/hooks';
import { CalendarPlus, Cake, CalendarDays, Check, ChevronLeft, ChevronRight, Link2, Pencil, Plus, Trash2 } from 'lucide-preact';
import { useStore } from '../../storage/store.js';
import { addCalendar, deleteEvent, removeCalendar, restoreEvent, saveEvent } from '../../storage/calendarActions.js';
import { EVENT_KINDS, MAX_SPAN_DAYS, calendarItems, itemText, monthGrid, monthLabel, monthOf, shiftMonth } from '../../models/calendar.js';
import { MAX_CALENDARS, maskCalendarUrl } from '../../display/ical.js';
import { Modal, Segmented, confirmDialog, toast } from '../../components/ui.jsx';
import { formatDayMonth, todayISO, weekdayName, WEEKDAY_SHORT } from '../../utils/dates.js';

/** Quantos itens cabem em cada dia da grade antes do "+N". */
const PER_CELL = 3;

export function CalendarView() {
  const s = useStore();
  const today = todayISO();
  const [month, setMonth] = useState(() => monthOf(today));
  const [day, setDay] = useState(today);
  const [form, setForm] = useState(null); // { kind, date } ou um registro para editar
  const grid = useMemo(() => monthGrid(month), [month]);
  const byDay = useMemo(
    () => calendarItems({ events: s.events, tasks: s.tasks, templates: s.taskTemplates, external: [], from: grid.from, to: grid.to, today }),
    [s.events, s.tasks, s.taskTemplates, grid, today],
  );
  const dayItems = byDay[day] ?? [];
  const readOnly = !!s.cloud?.readOnly;

  const go = (delta) => {
    const next = shiftMonth(month, delta);
    setMonth(next);
    setDay(next === monthOf(today) ? today : `${next}-01`);
  };
  const remove = (id) => {
    const removed = deleteEvent(id);
    if (removed) toast(`"${removed.title}" apagado`, { action: { label: 'Desfazer', onClick: () => restoreEvent(removed) } });
  };

  return (
    <div class="calendar-view">
      <div class="calendar-head">
        <div class="toolbar">
          <button type="button" class="icon-btn" aria-label="Mês anterior" onClick={() => go(-1)}>
            <ChevronLeft size={20} />
          </button>
          <h2 class="calendar-month" aria-live="polite">
            {monthLabel(month)}
          </h2>
          <button type="button" class="icon-btn" aria-label="Próximo mês" onClick={() => go(1)}>
            <ChevronRight size={20} />
          </button>
          {month !== monthOf(today) && (
            <button
              type="button"
              class="btn btn-ghost"
              onClick={() => {
                setMonth(monthOf(today));
                setDay(today);
              }}
            >
              Hoje
            </button>
          )}
        </div>
        {!readOnly && (
          <div class="toolbar">
            <button type="button" class="btn btn-primary" onClick={() => setForm({ kind: 'event', date: day })}>
              <CalendarPlus size={16} /> Novo compromisso
            </button>
            <button type="button" class="btn btn-secondary" onClick={() => setForm({ kind: 'birthday', date: day })}>
              <Cake size={16} /> Aniversário
            </button>
          </div>
        )}
      </div>

      <div class="calendar-grid card" role="grid" aria-label={monthLabel(month)}>
        <div class="calendar-row calendar-weekdays" role="row">
          {WEEKDAY_SHORT.map((w) => (
            <span key={w} role="columnheader">
              {w}
            </span>
          ))}
        </div>
        {grid.weeks.map((week) => (
          <div class="calendar-row" role="row" key={week[0].date}>
            {week.map(({ date, inMonth }) => {
              const items = byDay[date] ?? [];
              const n = Number(date.slice(8, 10));
              return (
                <button
                  key={date}
                  type="button"
                  role="gridcell"
                  class={`calendar-cell ${inMonth ? '' : 'out'} ${date === today ? 'today' : ''} ${date === day ? 'selected' : ''}`}
                  aria-selected={date === day ? 'true' : 'false'}
                  aria-label={`${weekdayName(date)}, ${formatDayMonth(date)}${items.length ? `: ${items.length} ${items.length === 1 ? 'item' : 'itens'}` : ''}`}
                  onClick={() => setDay(date)}
                >
                  <span class="calendar-day">{n}</span>
                  <span class="calendar-items" aria-hidden="true">
                    {items.slice(0, PER_CELL).map((it) => (
                      <span key={it.key} class={`calendar-item ${it.kind} ${it.done ? 'done' : ''}`}>
                        {itemText(it)}
                      </span>
                    ))}
                    {items.length > PER_CELL && <span class="calendar-more">+{items.length - PER_CELL}</span>}
                  </span>
                  {items.length > 0 && <span class="calendar-dots" aria-hidden="true">{items.length > 9 ? '9+' : '•'.repeat(Math.min(items.length, 3))}</span>}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      <section class="card card-pad calendar-day-panel" aria-labelledby="calendar-day-title">
        <h3 id="calendar-day-title" class="section-title" style="margin:0">
          <CalendarDays size={18} /> {weekdayName(day)}, {formatDayMonth(day)}
        </h3>
        {dayItems.length ? (
          <ul class="calendar-list">
            {dayItems.map((it) => (
              <li key={it.key} class={`calendar-entry ${it.kind}`}>
                <span class="calendar-entry-icon" aria-hidden="true">
                  {it.kind === 'birthday' ? <Cake size={16} /> : it.kind === 'task' ? <Check size={16} /> : <CalendarDays size={16} />}
                </span>
                <span class="grow">
                  <strong class={it.done ? 'calendar-done' : ''}>{itemText(it)}</strong>
                  <span class="xsmall muted" style="display:block">
                    {it.kind === 'task' ? `Tarefa da casa${it.done ? ' (feita)' : ''}` : it.kind === 'birthday' ? 'Aniversário (todo ano)' : it.part ? 'Vários dias' : 'Compromisso'}
                    {s.events[it.id]?.notes ? ` · ${s.events[it.id].notes}` : ''}
                  </span>
                </span>
                {!readOnly && (it.kind === 'event' || it.kind === 'birthday') && s.events[it.id] && (
                  <>
                    <button type="button" class="icon-btn" aria-label={`Editar ${it.title}`} onClick={() => setForm(s.events[it.id])}>
                      <Pencil size={16} />
                    </button>
                    <button type="button" class="icon-btn" aria-label={`Apagar ${it.title}`} onClick={() => remove(it.id)}>
                      <Trash2 size={16} />
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p class="small muted" style="margin:0">Nada neste dia.</p>
        )}
        {!readOnly && (
          <div class="toolbar">
            <button type="button" class="btn btn-ghost" onClick={() => setForm({ kind: 'event', date: day })}>
              <Plus size={16} /> Compromisso neste dia
            </button>
          </div>
        )}
      </section>

      <GoogleCalendars />

      {form && <EventForm initial={form} onClose={() => setForm(null)} />}
    </div>
  );
}

function EventForm({ initial, onClose }) {
  const editing = !!initial.id;
  const [kind, setKind] = useState(initial.kind ?? 'event');
  const [title, setTitle] = useState(initial.title ?? '');
  const [date, setDate] = useState(initial.date ?? todayISO());
  const [time, setTime] = useState(initial.time ?? '');
  const [multi, setMulti] = useState(!!initial.endDate);
  const [endDate, setEndDate] = useState(initial.endDate ?? '');
  const [knowYear, setKnowYear] = useState(!initial.noYear);
  const [notes, setNotes] = useState(initial.notes ?? '');
  const [error, setError] = useState('');

  const submit = (e) => {
    e.preventDefault();
    const r = saveEvent({
      id: initial.id,
      kind,
      title,
      date,
      time: kind === 'event' ? time : '',
      endDate: kind === 'event' && multi ? endDate : '',
      noYear: kind === 'birthday' && !knowYear,
      notes,
    });
    if (!r.ok) return setError(r.message);
    toast(editing ? 'Salvo' : kind === 'birthday' ? 'Aniversário salvo: aparece todo ano' : 'Compromisso salvo');
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={editing ? (kind === 'birthday' ? 'Editar aniversário' : 'Editar compromisso') : kind === 'birthday' ? 'Novo aniversário' : 'Novo compromisso'}
      footer={
        <>
          <button type="button" class="btn btn-ghost" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form="event-form" class="btn btn-primary">
            Salvar
          </button>
        </>
      }
    >
      <form id="event-form" class="form-section" onSubmit={submit}>
        {!editing && <Segmented options={EVENT_KINDS} value={kind} onChange={setKind} label="Tipo" block />}
        <label class="field">
          <span class="label">{kind === 'birthday' ? 'De quem é o aniversário' : 'Compromisso'}</span>
          <input
            class="input"
            value={title}
            maxLength={80}
            placeholder={kind === 'birthday' ? 'Ex.: Vó Maria' : 'Ex.: Pediatra da Ana, Reunião da escola'}
            onInput={(e) => setTitle(e.currentTarget.value)}
            autoFocus
          />
        </label>
        <div class="toolbar" style="align-items:flex-end">
          <label class="field">
            <span class="label">{kind === 'birthday' ? 'Data de nascimento' : multi ? 'Começa em' : 'Dia'}</span>
            <input class="input" type="date" value={date} onInput={(e) => setDate(e.currentTarget.value)} />
          </label>
          {kind === 'event' && !multi && (
            <label class="field">
              <span class="label">Horário (opcional)</span>
              <input class="input" type="time" value={time} onInput={(e) => setTime(e.currentTarget.value)} />
            </label>
          )}
          {kind === 'event' && multi && (
            <label class="field">
              <span class="label">Termina em</span>
              <input class="input" type="date" value={endDate} min={date} onInput={(e) => setEndDate(e.currentTarget.value)} />
            </label>
          )}
        </div>
        {kind === 'event' ? (
          <label class="switch">
            <input type="checkbox" checked={multi} onChange={(e) => setMulti(e.currentTarget.checked)} />
            <span>Dura vários dias (viagem, férias…, até {MAX_SPAN_DAYS} dias)</span>
          </label>
        ) : (
          <label class="switch">
            <input type="checkbox" checked={knowYear} onChange={(e) => setKnowYear(e.currentTarget.checked)} />
            <span>
              Sei o ano de nascimento
              <span class="xsmall muted" style="display:block">Com o ano, a tela mostra a idade (ex.: "Vó Maria (80)"). Sem ele, use qualquer ano na data.</span>
            </span>
          </label>
        )}
        <label class="field">
          <span class="label">Observação (opcional)</span>
          <input class="input" value={notes} maxLength={300} onInput={(e) => setNotes(e.currentTarget.value)} />
        </label>
        {error && (
          <span class="error" role="alert">
            {error}
          </span>
        )}
      </form>
    </Modal>
  );
}

/** Agendas do Google ligadas (só com a nuvem: quem lê a agenda é o gerador da imagem no GitHub). */
function GoogleCalendars() {
  const s = useStore();
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const list = s.calendars ?? [];
  const cloud = s.mode === 'cloud';
  const readOnly = !!s.cloud?.readOnly;

  const add = (e) => {
    e.preventDefault();
    const r = addCalendar({ name, url });
    if (!r.ok) return setError(r.message);
    setError('');
    setName('');
    setUrl('');
    toast('Agenda ligada. Os eventos aparecem no calendário da tela na próxima imagem.');
  };

  return (
    <section class="card card-pad form-section" aria-labelledby="agendas-google" style="margin-top:16px">
      <h3 id="agendas-google" class="section-title" style="margin:0">
        <Link2 size={18} /> Agendas do Google
      </h3>
      <p class="small muted" style="margin:0">
        Os eventos das agendas ligadas aqui aparecem no <strong>calendário da tela e-ink</strong>, junto com os compromissos acima. Eles não aparecem
        nesta página: quem lê a agenda é o GitHub, na hora de gerar a imagem da tela (o Google não deixa o navegador ler).
      </p>
      {!cloud ? (
        <p class="small muted" style="margin:0">Disponível com a conta da casa na nuvem (a tela e-ink também depende dela).</p>
      ) : (
        <>
          {list.length > 0 && (
            <ul class="calendar-list">
              {list.map((c) => (
                <li key={c.id} class="calendar-entry">
                  <span class="calendar-entry-icon" aria-hidden="true">
                    <CalendarDays size={16} />
                  </span>
                  <span class="grow">
                    <strong>{c.name}</strong>
                    <span class="xsmall muted" style="display:block">
                      {maskCalendarUrl(c.url)}
                      {c.addedBy ? ` · ligada por ${c.addedBy}` : ''}
                    </span>
                  </span>
                  {!readOnly && (
                    <button
                      type="button"
                      class="icon-btn"
                      aria-label={`Desligar ${c.name}`}
                      onClick={async () => {
                        const ok = await confirmDialog({
                          title: 'Desligar a agenda',
                          message: `Os eventos de "${c.name}" saem do calendário da tela na próxima imagem. Para o endereço parar de funcionar de vez, redefina-o no Google Agenda.`,
                          confirmLabel: 'Desligar',
                          danger: true,
                        });
                        if (ok) removeCalendar(c.id);
                      }}
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {!readOnly && list.length < MAX_CALENDARS && (
            <form class="form-section" style="gap:8px" onSubmit={add}>
              <div class="toolbar" style="align-items:flex-end">
                <label class="field" style="flex:1 1 160px">
                  <span class="label">Nome</span>
                  <input class="input" value={name} maxLength={40} placeholder="Ex.: Agenda do Bruno" onInput={(e) => setName(e.currentTarget.value)} />
                </label>
                <label class="field" style="flex:3 1 260px">
                  <span class="label">Endereço secreto no formato iCal</span>
                  <input
                    class="input"
                    type="password"
                    autocomplete="off"
                    spellcheck={false}
                    value={url}
                    placeholder="https://calendar.google.com/calendar/ical/…/basic.ics"
                    onInput={(e) => setUrl(e.currentTarget.value)}
                  />
                </label>
                <button type="submit" class="btn btn-secondary" disabled={!url.trim()}>
                  Ligar agenda
                </button>
              </div>
              {error && (
                <span class="error" role="alert">
                  {error}
                </span>
              )}
            </form>
          )}
          <details class="disclosure small">
            <summary>Como achar o endereço secreto (no computador)</summary>
            <ol style="margin:0;padding-left:20px;display:grid;gap:6px">
              <li>
                Abra o <strong>Google Agenda</strong> no navegador do computador (calendar.google.com). No celular o aplicativo não mostra esse
                endereço.
              </li>
              <li>
                À esquerda, em <strong>Minhas agendas</strong>, passe o mouse na agenda, clique em <strong>⋮</strong> →{' '}
                <strong>Configurações e compartilhamento</strong>.
              </li>
              <li>
                Desça até <strong>Integrar agenda</strong> e copie o <strong>Endereço secreto no formato iCal</strong> (termina em <code>basic.ics</code>
                ). Não é o "Endereço público".
              </li>
              <li>Cole aqui, dê um nome e toque em <strong>Ligar agenda</strong>. Cada pessoa da casa pode ligar a sua.</li>
            </ol>
            <p class="xsmall muted" style="margin:8px 0 0">
              Esse endereço deixa ler a agenda inteira (só ler). Ele fica nos dados da casa, que só as pessoas da casa e a conta da tela leem, e não vai
              para os backups. Na tela aparecem só o nome e o horário de cada evento. Se o endereço vazar, use <strong>Redefinir</strong> no Google e
              ligue de novo. A agenda é lida quando a imagem da tela é gerada: um evento novo no Google aparece na próxima geração (nos horários ou ao
              tocar em "Atualizar a tela agora").
            </p>
          </details>
        </>
      )}
    </section>
  );
}
