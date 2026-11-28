// Ações do calendário: compromissos e aniversários (coleção `events`) e as agendas do
// Google ligadas (meta/calendars). Regras puras em src/models/calendar.js e src/display/ical.js.

import { getState, persist, setState } from './store.js';
import { currentActor } from './actor.js';
import { editEvent, newEvent, validateEventInput } from '../models/calendar.js';
import { MAX_CALENDARS, normalizeCalendarList, validateCalendarInput } from '../display/ical.js';
import { uid } from '../utils/id.js';

function putEvents(list) {
  setState((s) => {
    const events = { ...s.events };
    for (const e of list) events[e.id] = e;
    return { events };
  });
  return persist(list.map((e) => ({ store: 'events', type: 'put', value: e })));
}

/**
 * Cria (sem `id`) ou altera (com `id`) um compromisso ou aniversário.
 * Devolve { ok, event } ou { ok: false, message }.
 */
export function saveEvent(input) {
  const message = validateEventInput(input);
  if (message) return { ok: false, message };
  const current = input.id ? getState().events[input.id] : null;
  const event = current ? editEvent(current, input, currentActor()) : newEvent(input, currentActor());
  putEvents([event]);
  return { ok: true, event };
}

/** Apaga um compromisso. Devolve o registro apagado (para "Desfazer"). */
export function deleteEvent(id) {
  const event = getState().events[id];
  if (!event) return null;
  setState((s) => {
    const events = { ...s.events };
    delete events[id];
    return { events };
  });
  persist([{ store: 'events', type: 'delete', key: id }]);
  return event;
}

/** Volta um compromisso apagado ("Desfazer"). */
export function restoreEvent(event) {
  if (event?.id) putEvents([event]);
}

// ---------- Agendas do Google ----------

function saveCalendars(list) {
  const clean = normalizeCalendarList(list);
  setState({ calendars: clean });
  return persist([{ store: 'meta', type: 'put', value: { key: 'calendars', value: { list: clean } } }]);
}

/** Liga uma agenda do Google pelo endereço secreto (iCal). Devolve { ok } ou { ok: false, message }. */
export function addCalendar({ name, url }) {
  const list = getState().calendars ?? [];
  if (list.length >= MAX_CALENDARS) return { ok: false, message: `No máximo ${MAX_CALENDARS} agendas.` };
  const message = validateCalendarInput({ name, url });
  if (message) return { ok: false, message };
  if (list.some((c) => c.url === url.trim())) return { ok: false, message: 'Essa agenda já está ligada.' };
  saveCalendars([...list, { id: uid('agenda'), name: name.trim(), url: url.trim(), addedBy: currentActor().name ?? '' }]);
  return { ok: true };
}

export function removeCalendar(id) {
  saveCalendars((getState().calendars ?? []).filter((c) => c.id !== id));
}
