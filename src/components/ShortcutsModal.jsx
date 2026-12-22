import { Modal } from './ui.jsx';
import { useStore } from '../storage/store.js';
import { montessoriOn } from '../models/constants.js';

// Os números seguem o menu: a Montessori só entra quando está ligada (Configurações → Preferências).
const MODULES_KEY = ['1 – 4', 'Ir para Cardápio, Compras, Estoque e Tarefas'];
const MODULES_KEY_MONTESSORI = ['1 – 5', 'Ir para Cardápio, Compras, Estoque, Tarefas e Montessori'];

const OTHER_SHORTCUTS = [
  ['← / →', 'Semana anterior / próxima'],
  ['T', 'Voltar para a semana atual'],
  ['/', 'Buscar na tela atual'],
  ['Esc', 'Fechar janelas'],
  ['?', 'Mostrar esta ajuda'],
];

export function ShortcutsModal({ open, onClose }) {
  const settings = useStore().settings;
  const shortcuts = [montessoriOn(settings) ? MODULES_KEY_MONTESSORI : MODULES_KEY, ...OTHER_SHORTCUTS];
  return (
    <Modal open={open} onClose={onClose} title="Atalhos de teclado" size="sm">
      <table class="table">
        <tbody>
          {shortcuts.map(([k, d]) => (
            <tr key={k}>
              <td class="nowrap">
                <span class="kbd">{k}</span>
              </td>
              <td>{d}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Modal>
  );
}
