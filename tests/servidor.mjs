// Servidor de visualização do site (vite preview) para os testes de tela e da nuvem.
//
// O Vite é ligado direto pelo Node, não pelo `npx`: assim, ao terminar, desligar o servidor
// desliga de verdade. Com o `npx`, só o "embrulho" morria e o servidor continuava ligado; desde
// o Vite 8.4 um servidor esquecido impede o próximo de subir ("Found another Vite preview
// process for this project"), e o teste seguinte falhava com "conexão recusada".

import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VITE = path.join(root, 'node_modules/vite/bin/vite.js');

/**
 * Liga o servidor e espera `url` responder. Devolve `{ stop }`; o servidor também é desligado
 * quando o teste termina (mesmo com erro). Se não subir em 20 s, falha com a mensagem do Vite.
 */
export async function startPreview({ port, url, outDir = null }) {
  const args = [VITE, 'preview', '--port', String(port), '--strictPort', ...(outDir ? ['--outDir', outDir] : [])];
  const proc = spawn(process.execPath, args, { cwd: root, stdio: ['ignore', 'ignore', 'pipe'] });
  let errors = '';
  proc.stderr.on('data', (d) => {
    errors += d;
  });
  let exited = false;
  proc.on('exit', () => {
    exited = true;
  });
  const stop = () => {
    if (!exited) proc.kill();
  };
  process.on('exit', stop);
  for (let i = 0; i < 100 && !exited; i++) {
    try {
      if ((await fetch(url)).ok) return { stop };
    } catch {
      /* ainda subindo */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  stop();
  throw new Error(`O servidor de visualização não subiu em ${url}.${errors.trim() ? `\n${errors.trim()}` : ''}`);
}
