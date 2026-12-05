import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// A throwaway HOME plus a context that records output and never touches the real machine.
export function sandbox({ commands = [], answers = [], interactive = true } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wl-init-'));
  const home = path.join(root, 'home');
  const cwd = path.join(root, 'project');
  fs.mkdirSync(home, { recursive: true });
  fs.mkdirSync(cwd, { recursive: true });
  const log = { out: [], err: [], ran: [], asked: [] };
  let tick = 0;
  const ctx = {
    home, cwd, env: {},
    out: (s) => log.out.push(s),
    err: (s) => log.err.push(s),
    now: () => new Date(2026, 11, 5, 12, 0, tick++),
    hasCommand: (c) => commands.includes(c),
    run: (cmd, args) => { log.ran.push([cmd, ...args]); return { ok: true, output: '' }; },
    interactive,
    ask: async (q) => { log.asked.push(q); return answers.length ? answers.shift() : false; },
  };
  const text = () => log.out.join('\n');
  const file = (...p) => path.join(home, ...p);
  const read = (f) => fs.readFileSync(f, 'utf8');
  return { root, home, cwd, ctx, log, text, file, read };
}
