import fs from 'node:fs';
import path from 'node:path';
import * as json from './json.js';
import * as toml from './toml.js';

export const NAME = 'wunderlust';
export const URL = 'https://wunderlust.xyz/api/mcp';

const read = (file) => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null);
const tilde = (file, home) => (file.startsWith(home) ? '~' + file.slice(home.length) : file);

// A plan says what we found and what we would do. cli.js shows it, asks, then applies it.
// status: add | remove | present | absent | conflict | error

function planJson({ file, entry, uninstall }) {
  const before = read(file);
  let obj;
  try {
    obj = json.parse(before ?? '', file);
  } catch (e) {
    return { status: 'error', note: e.message };
  }
  const current = json.getServer(obj, NAME);
  if (!uninstall) {
    if (!current) return { status: 'add', file, before: before ?? '', after: json.serialize(json.withServer(obj, NAME, entry), before ?? '') };
    if (current.url === URL) return { status: 'present', file };
    return { status: 'conflict', file, note: `${file} already has a "${NAME}" server with a different address. I left it alone.` };
  }
  if (!current) return { status: 'absent', file };
  if (current.url !== URL) return { status: 'conflict', file, note: `The "${NAME}" server in ${file} points somewhere else. I left it alone.` };
  return { status: 'remove', file, before, after: json.serialize(json.withoutServer(obj, NAME), before) };
}

function planToml({ file, uninstall }) {
  const before = read(file) ?? '';
  const found = toml.findEntry(before, NAME);
  if (found.state === 'other') {
    return { status: 'conflict', file, note: `${file} mentions "${NAME}" in a form I do not edit. Change it by hand if needed.` };
  }
  if (!uninstall) {
    if (found.state === 'none') return { status: 'add', file, before, after: toml.addEntry(before, NAME, URL) };
    if (found.url === URL) return { status: 'present', file };
    return { status: 'conflict', file, note: `${file} already has [mcp_servers.${NAME}] with a different url. I left it alone.` };
  }
  if (found.state === 'none') return { status: 'absent', file };
  if (found.url !== URL) return { status: 'conflict', file, note: `[mcp_servers.${NAME}] in ${file} points somewhere else. I left it alone.` };
  return { status: 'remove', file, before, after: toml.removeEntry(before, NAME) };
}

function codexFile(ctx, project) {
  if (project) return path.join(ctx.cwd, '.codex', 'config.toml');
  return path.join(ctx.env.CODEX_HOME || path.join(ctx.home, '.codex'), 'config.toml');
}

export const clients = {
  claude: {
    label: 'Claude Code',
    docs: 'https://code.claude.com/docs/en/mcp',
    detect: (ctx) => ctx.hasCommand('claude') || fs.existsSync(path.join(ctx.home, '.claude')) || fs.existsSync(path.join(ctx.home, '.claude.json')),
    plan(ctx, { project, uninstall }) {
      const scope = project ? 'project' : 'user';
      const file = project ? path.join(ctx.cwd, '.mcp.json') : path.join(ctx.home, '.claude.json');
      const entry = { type: 'http', url: URL };
      const filePlan = planJson({ file, entry, uninstall });
      if (!ctx.hasCommand('claude')) return filePlan;
      // The claude CLI is the documented way, so use it when it exists.
      // Status comes from the file, but if the file is unreadable the CLI can still try.
      if (['present', 'absent', 'conflict'].includes(filePlan.status)) return filePlan;
      const argv = uninstall
        ? ['mcp', 'remove', NAME, '--scope', scope]
        : ['mcp', 'add', '--transport', 'http', '--scope', scope, NAME, URL];
      return { status: uninstall ? 'remove' : 'add', via: 'cli', command: ['claude', ...argv], file };
    },
  },
  cursor: {
    label: 'Cursor',
    docs: 'https://cursor.com/docs/context/mcp',
    detect: (ctx) => fs.existsSync(path.join(ctx.home, '.cursor')),
    plan(ctx, { project, uninstall }) {
      const file = project ? path.join(ctx.cwd, '.cursor', 'mcp.json') : path.join(ctx.home, '.cursor', 'mcp.json');
      return planJson({ file, entry: { url: URL }, uninstall });
    },
  },
  codex: {
    label: 'Codex',
    docs: 'https://developers.openai.com/codex/mcp',
    detect: (ctx) => ctx.hasCommand('codex') || fs.existsSync(path.dirname(codexFile(ctx, false))),
    plan(ctx, { project, uninstall }) {
      return planToml({ file: codexFile(ctx, project), uninstall });
    },
  },
};

export const aliases = { 'claude-code': 'claude', claudecode: 'claude' };
export { tilde };
