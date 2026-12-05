import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import { spawnSync } from 'node:child_process';
import { clients, aliases, NAME, URL, tilde } from './clients.js';

const CONNECT = 'https://wunderlust.xyz/connect?utm_source=github&utm_campaign=guerrilla-init';

const HELP = `wunderlust-init: add the free Wunderlust MCP server to your AI agent tools.

Usage: npx github:wunderlustxyz/init [options]

  --client <name>   claude, cursor or codex (repeat or use commas). Default: every one found.
  --project         Write to this project instead of your user config
                    (.mcp.json, .cursor/mcp.json, .codex/config.toml).
  --dry-run         Show exactly what would change, write nothing.
  --yes, -y         Do not ask before writing.
  --uninstall       Remove the Wunderlust server again.
  --check           Send one MCP initialize request to ${URL} and exit.
  --help, -h        Show this help.
  --version, -v     Show the version.

Server: ${URL} (streamable HTTP, no sign-in).
No telemetry. The only network call is --check.
`;

export function parseArgs(argv) {
  const o = { clients: [], yes: false, dryRun: false, project: false, uninstall: false, check: false, help: false, version: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--yes' || a === '-y') o.yes = true;
    else if (a === '--dry-run') o.dryRun = true;
    else if (a === '--project') o.project = true;
    else if (a === '--uninstall') o.uninstall = true;
    else if (a === '--check') o.check = true;
    else if (a === '--help' || a === '-h') o.help = true;
    else if (a === '--version' || a === '-v') o.version = true;
    else if (a === '--client' || a.startsWith('--client=')) {
      const v = a === '--client' ? argv[++i] : a.slice(9);
      if (!v) throw new Error('--client needs a name: claude, cursor or codex');
      o.clients.push(...v.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean));
    } else throw new Error(`Unknown option ${a}. Try --help.`);
  }
  o.clients = o.clients.map((c) => aliases[c] || c);
  for (const c of o.clients) if (!clients[c]) throw new Error(`Unknown client "${c}". Choose from: ${Object.keys(clients).join(', ')}.`);
  return o;
}

// A small line diff: trim the common start and end, show the middle with two lines of context.
export function diff(before, after, file) {
  const lines = (t) => (t === '' ? [] : t.replace(/\n$/, '').split('\n'));
  const a = lines(before);
  const b = lines(after);
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) s++;
  let e = 0;
  while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
  const ctxBefore = a.slice(Math.max(0, s - 2), s).map((l) => '  ' + l);
  const ctxAfter = a.slice(a.length - e, a.length - e + 2).map((l) => '  ' + l);
  return [
    before === '' ? '--- /dev/null' : `--- ${file}`,
    `+++ ${file}`,
    ...ctxBefore,
    ...a.slice(s, a.length - e).map((l) => '- ' + l),
    ...b.slice(s, b.length - e).map((l) => '+ ' + l),
    ...ctxAfter,
  ].join('\n');
}

function stamp(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

const yes = (line) => /^y(es)?$/i.test(line.trim());

function defaultContext() {
  let rl;
  const queued = [];
  const waiting = [];
  const env = process.env;
  const ctx = {
    home: os.homedir(),
    cwd: process.cwd(),
    env,
    out: (s) => process.stdout.write(s + '\n'),
    err: (s) => process.stderr.write(s + '\n'),
    now: () => new Date(),
    hasCommand(cmd) {
      const r = spawnSync(cmd, ['--version'], { stdio: 'ignore', env, shell: process.platform === 'win32' });
      return !r.error && r.status === 0;
    },
    run(cmd, args) {
      const r = spawnSync(cmd, args, { encoding: 'utf8', env, shell: process.platform === 'win32' });
      return { ok: !r.error && r.status === 0, output: `${r.stdout || ''}${r.stderr || ''}`.trim() };
    },
    interactive: Boolean(process.stdin.isTTY),
    // One reader for the whole run, so answers typed or piped ahead of time are not lost.
    ask(question) {
      if (!rl) {
        rl = readline.createInterface({ input: process.stdin });
        rl.on('line', (line) => (waiting.length ? waiting.shift()(yes(line)) : queued.push(yes(line))));
        rl.on('close', () => waiting.splice(0).forEach((w) => w(false)));
      }
      process.stdout.write(question);
      return new Promise((resolve) => (queued.length ? resolve(queued.shift()) : waiting.push(resolve)));
    },
    close: () => rl && rl.close(),
  };
  return ctx;
}

export async function check(ctx, fetchFn = globalThis.fetch) {
  const body = { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'wunderlust-init', version: '0.1.0' } } };
  const res = await fetchFn(URL, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify(body) });
  const text = await res.text();
  const data = /^data:\s*(.+)$/m.exec(text);
  let msg;
  try { msg = JSON.parse(data ? data[1] : text); } catch { /* handled below */ }
  if (!res.ok || !msg || !msg.result) {
    ctx.err(`Check failed: HTTP ${res.status} from ${URL}`);
    return 1;
  }
  const info = msg.result.serverInfo || {};
  ctx.out(`OK: ${info.name || 'server'} ${info.version || ''} answered initialize (protocol ${msg.result.protocolVersion}).`.replace('  ', ' '));
  return 0;
}

function describe(plan, ctx) {
  const out = [];
  if (plan.via === 'cli') {
    out.push(`  Will run:  ${plan.command.join(' ')}`);
    out.push(`  This changes ${tilde(plan.file, ctx.home)} (backed up first).`);
  } else {
    out.push(`  Will edit: ${tilde(plan.file, ctx.home)}${plan.before === '' ? ' (new file)' : ' (backed up first)'}`);
    out.push(diff(plan.before, plan.after, tilde(plan.file, ctx.home)).split('\n').map((l) => '    ' + l).join('\n'));
  }
  return out.join('\n');
}

function apply(plan, ctx) {
  if (plan.file && fs.existsSync(plan.file)) {
    const backup = `${plan.file}.bak-${stamp(ctx.now())}`;
    fs.copyFileSync(plan.file, backup);
    ctx.out(`  Backup: ${tilde(backup, ctx.home)}`);
  }
  if (plan.via === 'cli') {
    const [cmd, ...args] = plan.command;
    const r = ctx.run(cmd, args);
    if (!r.ok) throw new Error(`${plan.command.join(' ')} failed:\n${r.output}`);
    return;
  }
  fs.mkdirSync(path.dirname(plan.file), { recursive: true });
  fs.writeFileSync(plan.file, plan.after);
}

export async function main(argv, ctx = defaultContext()) {
  try {
    return await run(argv, ctx);
  } finally {
    if (ctx.close) ctx.close();
  }
}

async function run(argv, ctx) {
  const opts = parseArgs(argv);
  if (opts.help) { ctx.out(HELP); return 0; }
  if (opts.version) {
    const pkg = JSON.parse(fs.readFileSync(new globalThis.URL('../package.json', import.meta.url), 'utf8'));
    ctx.out(pkg.version);
    return 0;
  }
  if (opts.check) return check(ctx);

  const keys = opts.clients.length ? [...new Set(opts.clients)] : Object.keys(clients).filter((k) => clients[k].detect(ctx));
  if (!keys.length) {
    ctx.out('I did not find Claude Code, Cursor or Codex on this machine.');
    ctx.out('If you use one anyway, run again with --client claude, --client cursor or --client codex.');
    return 1;
  }
  const verb = opts.uninstall ? 'Removing' : 'Adding';
  ctx.out(`${opts.clients.length ? 'Using' : 'Found'}: ${keys.map((k) => clients[k].label).join(', ')}`);
  ctx.out(`${verb} the "${NAME}" MCP server (${URL})${opts.project ? ' for this project' : ''}.${opts.dryRun ? ' Dry run: nothing will be written.' : ''}`);

  let failed = false;
  let done = 0;
  let wrote = false;
  let warnedTty = false;
  for (const key of keys) {
    const client = clients[key];
    ctx.out(`\n${client.label}`);
    const plan = client.plan(ctx, { project: opts.project, uninstall: opts.uninstall });
    if (plan.status === 'error' || plan.status === 'conflict') { ctx.err(`  ${plan.note}`); failed = true; continue; }
    if (plan.status === 'present') { ctx.out(`  Already set up in ${tilde(plan.file, ctx.home)}. Nothing to do.`); done++; continue; }
    if (plan.status === 'absent') { ctx.out(`  Not installed in ${tilde(plan.file, ctx.home)}. Nothing to do.`); continue; }
    ctx.out(describe(plan, ctx));
    if (opts.dryRun) continue;
    if (!opts.yes) {
      if (!ctx.interactive) {
        if (!warnedTty) { ctx.err('  Not an interactive terminal, so I did not write anything. Add --yes to apply.'); warnedTty = true; }
        continue;
      }
      if (!(await ctx.ask(`  ${opts.uninstall ? 'Remove from' : 'Add to'} ${client.label}? [y/N] `))) { ctx.out('  Skipped.'); continue; }
    }
    try {
      apply(plan, ctx);
      ctx.out(`  Done.`);
      done++; wrote = true;
    } catch (e) {
      ctx.err(`  ${e.message}`);
      failed = true;
    }
  }

  if (done && !opts.uninstall && !opts.dryRun) {
    ctx.out('\nNext step');
    ctx.out('  Restart your agent if it was open, then try:');
    ctx.out('    Find me a landing page with editorial type, use wunderlust');
    ctx.out(`  Connect page: ${CONNECT}`);
    ctx.out('  Claim an @handle there to get the Early Member badge while spots last.');
  } else if (wrote && opts.uninstall) {
    ctx.out('\nRemoved. Restart your agent to drop the server.');
  }
  return failed ? 1 : 0;
}
