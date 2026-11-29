// Seletor de refeição: Escrever (comida escrita à mão) | Fora de casa.
// (Desde a 1.9 o cardápio não usa mais receitas nem marmitas: pedido do dono.)
// Desktop: modal centralizado. Celular: tela cheia (bottom sheet alto), com rodapé fixo.

import { useMemo, useState } from 'preact/hooks';
import { Check, MapPin, PencilLine, Trash2, History } from 'lucide-preact';
import { Modal, Chip, Segmented, toast } from '../../components/ui.jsx';
import { useStore } from '../../storage/store.js';
import { addMeals, replaceMeal, forgetMealText, restoreMealText } from '../../storage/actions.js';
import { cleanMealTags, knownMealTags, suggestMealTexts } from '../../services/mealTexts.js';
import { MealTags } from './MealTags.jsx';
import { compositionLabel, proteinLabel, slotLabel } from '../../models/constants.js';
import { formatDayMonth, weekDates, weekdayName, weekdayShort } from '../../utils/dates.js';
import { useIsPhone } from '../../utils/hooks.js';

const TABS = [
  { id: 'text', label: 'Escrever', icon: PencilLine },
  { id: 'out', label: 'Fora de casa', icon: MapPin },
];

export function MealPicker({ weekId, date, slot, replaceEntryId = null, onClose }) {
  const s = useStore();
  const isPhone = useIsPhone();
  const [tab, setTab] = useState('text');
  const [repeat, setRepeat] = useState([]); // outras datas

  const [text, setText] = useState('');
  const [note, setNote] = useState('');
  // Categorias opcionais da comida escrita. Enquanto a pessoa não mexe, vêm do histórico
  // (mesma comida escrita antes); depois de mexer, valem as escolhidas.
  const [tagsChosen, setTagsChosen] = useState(null);
  const weeks = s.weeks;
  const mealTexts = s.mealTexts;
  const readOnly = !!s.cloud?.readOnly;
  // Comidas já escritas antes: as mais usadas, ou as parecidas com o que está sendo digitado.
  const written = useMemo(
    () => (tab === 'text' ? suggestMealTexts({ stored: mealTexts, weeks, query: text, max: text.trim() ? 8 : 12 }) : []),
    [tab, weeks, mealTexts, text],
  );
  const knownTags = useMemo(() => (tab === 'text' ? knownMealTags({ stored: mealTexts, weeks, text }) : null), [tab, mealTexts, weeks, text]);
  const tags = tagsChosen ?? knownTags ?? cleanMealTags(null);
  const pickWritten = (w) => {
    setText(w.text);
    setTagsChosen(null);
  };
  const forget = (t) => {
    const before = forgetMealText(t);
    toast(`“${t}” apagada das sugestões`, { action: { label: 'Desfazer', onClick: () => restoreMealText(t, before) } });
  };

  const targets = [{ date, slot }, ...repeat.filter((d) => d !== date).map((d) => ({ date: d, slot }))];
  const where = replaceEntryId ? `${slotLabel(slot)} · ${weekdayName(date)} ${formatDayMonth(date)}` : `${weekdayName(date)} ${formatDayMonth(date)}`;

  function save(dataList) {
    if (replaceEntryId) {
      replaceMeal(weekId, date, slot, replaceEntryId, dataList);
      toast('Refeição substituída');
    } else {
      for (const data of dataList) addMeals(weekId, targets, data);
      const n = dataList.length * targets.length;
      toast(n === 1 ? 'Refeição adicionada' : `${n} refeições adicionadas`);
    }
    onClose();
  }

  function confirm() {
    if (tab === 'text') {
      if (!text.trim()) return toast('Escreva o que vai ter na refeição', { type: 'error' });
      // composition/protein sempre presentes: "nenhuma" também é uma escolha (limpa o histórico).
      const t = cleanMealTags(tags);
      save([{ kind: 'text', text: text.trim(), note: note.trim(), composition: t.composition, protein: t.protein }]);
    } else save([{ kind: 'out', text: text.trim(), note: note.trim() }]);
  }

  const dates = weekDates(weekId);
  const confirmLabel = replaceEntryId ? 'Substituir' : 'Adicionar';

  return (
    <Modal
      open
      onClose={onClose}
      full
      size="lg"
      title={replaceEntryId ? 'Substituir refeição' : slotLabel(slot)}
      subtitle={where}
      footer={
        <>
          {!replaceEntryId && (
            <div class="repeat-days" style="width:100%;margin-bottom:4px">
              <span class="small muted" id="repeat-label">Repetir em:</span>
              {dates.map((d) => (
                <Chip
                  key={d}
                  pressed={d === date || repeat.includes(d)}
                  disabled={d === date}
                  aria-label={`Repetir na ${weekdayName(d)}`}
                  onClick={() => setRepeat((r) => (r.includes(d) ? r.filter((x) => x !== d) : [...r, d]))}
                >
                  {weekdayShort(d)}
                </Chip>
              ))}
            </div>
          )}
          <button type="button" class="btn btn-secondary keep hide-mobile" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" class="btn btn-primary" onClick={confirm}>
            <Check size={18} /> {confirmLabel}
          </button>
        </>
      }
    >
      <div class="picker-sticky">
        <Segmented options={TABS} value={tab} onChange={setTab} label="Tipo de refeição" block />
      </div>

      {tab === 'text' && (
        <div class="form-grid" style="margin-top:4px">
          <label class="field">
            <span class="label">O que vai ter?</span>
            <input
              class="input"
              value={text}
              maxLength={120}
              autoFocus={!isPhone}
              placeholder="Ex.: arroz, feijão e bife acebolado"
              onInput={(e) => setText(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  confirm();
                }
              }}
            />
          </label>
          {written.length > 0 && (
            <div class="field">
              <span class="label">{text.trim() ? 'Já escritas antes, parecidas' : 'Já escritas antes'}</span>
              <div class="picker-list written-list" role="list" aria-label="Comidas já escritas">
                {written.map((w) => (
                  <WrittenRow key={w.key} item={w} onPick={() => pickWritten(w)} onForget={readOnly ? null : () => forget(w.text)} />
                ))}
              </div>
              <span class="hint">Toque para usar. A lixeira tira só da lista de sugestões; o cardápio não muda.</span>
            </div>
          )}
          <MealTags value={tags} onChange={setTagsChosen} />
          <label class="field">
            <span class="label">Observação (opcional)</span>
            <input class="input" value={note} maxLength={200} onInput={(e) => setNote(e.currentTarget.value)} />
          </label>
        </div>
      )}

      {tab === 'out' && (
        <div class="form-grid" style="margin-top:4px">
          <label class="field">
            <span class="label">Onde? (opcional)</span>
            <input class="input" value={text} maxLength={120} placeholder="Ex.: restaurante, casa da vó" onInput={(e) => setText(e.currentTarget.value)} />
          </label>
          <label class="field">
            <span class="label">Observação</span>
            <input class="input" value={note} maxLength={200} onInput={(e) => setNote(e.currentTarget.value)} />
          </label>
        </div>
      )}
    </Modal>
  );
}

/** "Massa, Proteína (Frango)" — categorias guardadas, para mostrar na sugestão. */
function tagSummary(item) {
  const t = cleanMealTags(item);
  return t.composition.map((c) => (c === 'proteina' && t.protein ? `Proteína (${proteinLabel(t.protein)})` : compositionLabel(c))).join(', ');
}

/** Comida escrita antes: toque para usar; lixeira para tirar das sugestões (ex.: escrita errada). */
function WrittenRow({ item, onPick, onForget, hint = null }) {
  const uses = [item.n > 1 ? `${item.n} vezes` : item.n === 1 ? '1 vez' : '', tagSummary(item)].filter(Boolean).join(' · ');
  return (
    <div class="picker-row written-row" role="listitem">
      <button type="button" onClick={onPick}>
        <History size={16} aria-hidden="true" />
        <span class="p-main">
          <span class="p-name">{item.text}</span>
          {(hint || uses) && <span class="p-sub">{[hint, uses].filter(Boolean).join(' · ')}</span>}
        </span>
      </button>
      {onForget && (
        <button type="button" class="icon-btn written-trash" aria-label={`Apagar “${item.text}” das sugestões`} title="Apagar das sugestões" onClick={onForget}>
          <Trash2 size={18} />
        </button>
      )}
    </div>
  );
}
