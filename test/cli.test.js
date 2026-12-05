import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { main, parseArgs, diff, check } from '../src/cli.js';
import { sandbox } from './helpers.js';

const URL = 'https://wunderlust.xyz/api/mcp';
const backups = (dir) => fs.readdirSync(dir).filter((f) => f.includes('.bak-'));

test('parseArgs handles flags and client lists', () => {
  const o = parseArgs(['--client', 'claude-code,cursor', '--client=codex', '--yes', '--dry-run', '--project', '--uninstall']);
  assert.deepEqual(o.clients, ['claude', 'cursor', 'codex']);
  assert.ok(o.yes && o.dryRun && o.project && o.uninstall);
  assert.throws(() => parseArgs(['--client', 'emacs']), /Unknown client/);
  assert.throws(() => parseArgs(['--nope']), /Unknown option/);
});

test('diff shows only the changed lines', () => {
  const d = diff('a\nb\n', 'a\nb\nc\n', 'f');
  assert.match(d, /\+ c/);
  assert.doesNotMatch(d, /^- /m);
});

test('cursor: creates the file, backs up nothing when new, merges when present', async () => {
  const s = sandbox();
  fs.mkdirSync(s.file('.cursor'));
  assert.equal(await main(['--yes'], s.ctx), 0);
  const f = s.file('.cursor', 'mcp.json');
  assert.deepEqual(JSON.parse(s.read(f)), { mcpServers: { wunderlust: { url: URL } } });
  assert.equal(backups(s.file('.cursor')).length, 0);
});

test('cursor: keeps other servers and other keys, writes a backup', async () => {
  const s = sandbox();
  fs.mkdirSync(s.file('.cursor'));
  const f = s.file('.cursor', 'mcp.json');
  const original = '{\n    "mcpServers": { "other": { "command": "npx", "args": ["x"] } },\n    "extra": 1\n}\n';
  fs.writeFileSync(f, original);
  assert.equal(await main(['--yes'], s.ctx), 0);
  const after = JSON.parse(s.read(f));
  assert.deepEqual(after.mcpServers.other, { command: 'npx', args: ['x'] });
  assert.equal(after.extra, 1);
  assert.equal(after.mcpServers.wunderlust.url, URL);
  assert.match(s.read(f), /^ {4}"mcpServers"/m, 'keeps the 4 space indent');
  const bak = backups(s.file('.cursor'));
  assert.equal(bak.length, 1);
  assert.equal(s.read(path.join(s.file('.cursor'), bak[0])), original);
});

test('cursor: running twice is idempotent', async () => {
  const s = sandbox();
  fs.mkdirSync(s.file('.cursor'));
  await main(['--yes'], s.ctx);
  const once = s.read(s.file('.cursor', 'mcp.json'));
  assert.equal(await main(['--yes'], s.ctx), 0);
  assert.equal(s.read(s.file('.cursor', 'mcp.json')), once);
  assert.match(s.text(), /Already set up/);
  assert.equal(backups(s.file('.cursor')).length, 0);
});

test('cursor: a broken json file is left alone', async () => {
  const s = sandbox();
  fs.mkdirSync(s.file('.cursor'));
  const f = s.file('.cursor', 'mcp.json');
  fs.writeFileSync(f, '{ // comment\n "mcpServers": {} }');
  assert.equal(await main(['--yes'], s.ctx), 1);
  assert.equal(s.read(f), '{ // comment\n "mcpServers": {} }');
  assert.match(s.log.err.join('\n'), /not plain JSON/);
});

test('cursor: another wunderlust entry with a different url is not overwritten', async () => {
  const s = sandbox();
  fs.mkdirSync(s.file('.cursor'));
  const f = s.file('.cursor', 'mcp.json');
  fs.writeFileSync(f, '{"mcpServers":{"wunderlust":{"url":"https://example.com/mcp"}}}');
  assert.equal(await main(['--yes'], s.ctx), 1);
  assert.match(s.read(f), /example\.com/);
});

test('dry run writes nothing and prints the diff', async () => {
  const s = sandbox();
  fs.mkdirSync(s.file('.cursor'));
  fs.mkdirSync(s.file('.codex'));
  assert.equal(await main(['--dry-run'], s.ctx), 0);
  assert.equal(fs.existsSync(s.file('.cursor', 'mcp.json')), false);
  assert.equal(fs.existsSync(s.file('.codex', 'config.toml')), false);
  assert.match(s.text(), /^ +\+ +"url": "https:\/\/wunderlust\.xyz\/api\/mcp"/m);
  assert.match(s.text(), /\+ url = "https:\/\/wunderlust\.xyz\/api\/mcp"/);
  assert.equal(s.log.asked.length, 0);
});

test('asks y/N before each write and respects no', async () => {
  const s = sandbox({ answers: [false, true] });
  fs.mkdirSync(s.file('.cursor'));
  fs.mkdirSync(s.file('.codex'));
  await main([], s.ctx);
  assert.equal(s.log.asked.length, 2);
  assert.equal(fs.existsSync(s.file('.cursor', 'mcp.json')), false, 'first answer was no');
  assert.equal(fs.existsSync(s.file('.codex', 'config.toml')), true, 'second answer was yes');
});

test('without a terminal and without --yes it writes nothing', async () => {
  const s = sandbox({ interactive: false });
  fs.mkdirSync(s.file('.cursor'));
  await main([], s.ctx);
  assert.equal(fs.existsSync(s.file('.cursor', 'mcp.json')), false);
  assert.match(s.log.err.join('\n'), /--yes/);
});

test('codex: appends a table, keeps the rest, is idempotent, uninstalls cleanly', async () => {
  const s = sandbox();
  fs.mkdirSync(s.file('.codex'));
  const f = s.file('.codex', 'config.toml');
  const original = '# mine\nmodel = "gpt"\n\n[mcp_servers.context7]\ncommand = "npx"\nargs = ["-y", "@upstash/context7-mcp"]\n';
  fs.writeFileSync(f, original);
  assert.equal(await main(['--client', 'codex', '--yes'], s.ctx), 0);
  assert.equal(s.read(f), `${original}\n[mcp_servers.wunderlust]\nurl = "${URL}"\n`);
  assert.equal(await main(['--client', 'codex', '--yes'], s.ctx), 0);
  assert.equal(s.read(f).split('[mcp_servers.wunderlust]').length, 2, 'no duplicate');
  assert.equal(await main(['--client', 'codex', '--yes', '--uninstall'], s.ctx), 0);
  assert.equal(s.read(f), original);
  assert.equal(backups(s.file('.codex')).length, 2);
});

test('codex: CODEX_HOME is respected', async () => {
  const s = sandbox();
  s.ctx.env = { CODEX_HOME: path.join(s.root, 'elsewhere') };
  assert.equal(await main(['--client', 'codex', '--yes'], s.ctx), 0);
  assert.ok(fs.existsSync(path.join(s.root, 'elsewhere', 'config.toml')));
});

test('uninstall removes only our json entry', async () => {
  const s = sandbox();
  fs.mkdirSync(s.file('.cursor'));
  const f = s.file('.cursor', 'mcp.json');
  fs.writeFileSync(f, JSON.stringify({ mcpServers: { other: { url: 'https://a.example/mcp' } } }, null, 2) + '\n');
  await main(['--yes'], s.ctx);
  assert.equal(await main(['--yes', '--uninstall'], s.ctx), 0);
  assert.deepEqual(JSON.parse(s.read(f)), { mcpServers: { other: { url: 'https://a.example/mcp' } } });
  assert.equal(await main(['--yes', '--uninstall'], s.ctx), 0);
  assert.match(s.text(), /Not installed/);
});

test('--project writes into the project folder, not home', async () => {
  const s = sandbox();
  assert.equal(await main(['--client', 'cursor,codex,claude', '--project', '--yes'], s.ctx), 0);
  assert.ok(fs.existsSync(path.join(s.cwd, '.cursor', 'mcp.json')));
  assert.ok(fs.existsSync(path.join(s.cwd, '.codex', 'config.toml')));
  assert.deepEqual(JSON.parse(s.read(path.join(s.cwd, '.mcp.json'))), { mcpServers: { wunderlust: { type: 'http', url: URL } } });
  assert.equal(fs.readdirSync(s.home).length, 0, 'home untouched');
});

test('claude without the CLI edits ~/.claude.json and keeps the rest', async () => {
  const s = sandbox();
  fs.writeFileSync(s.file('.claude.json'), JSON.stringify({ numStartups: 7, projects: { '/x': {} }, mcpServers: { a: { type: 'http', url: 'https://a/mcp' } } }, null, 2));
  assert.equal(await main(['--client', 'claude', '--yes'], s.ctx), 0);
  const j = JSON.parse(s.read(s.file('.claude.json')));
  assert.equal(j.numStartups, 7);
  assert.deepEqual(j.mcpServers.wunderlust, { type: 'http', url: URL });
  assert.ok(j.mcpServers.a);
  assert.equal(s.log.ran.length, 0);
});

test('claude with the CLI runs claude mcp add, after a backup', async () => {
  const s = sandbox({ commands: ['claude'] });
  fs.writeFileSync(s.file('.claude.json'), '{"numStartups":1}');
  assert.equal(await main(['--client', 'claude', '--yes'], s.ctx), 0);
  assert.deepEqual(s.log.ran, [['claude', 'mcp', 'add', '--transport', 'http', '--scope', 'user', 'wunderlust', URL]]);
  assert.equal(backups(s.home).length, 1);
});

test('claude CLI: dry run only prints the command; uninstall uses mcp remove', async () => {
  const s = sandbox({ commands: ['claude'] });
  await main(['--client', 'claude', '--dry-run'], s.ctx);
  assert.equal(s.log.ran.length, 0);
  assert.match(s.text(), /claude mcp add --transport http --scope user wunderlust https:\/\/wunderlust\.xyz\/api\/mcp/);
  fs.writeFileSync(s.file('.claude.json'), JSON.stringify({ mcpServers: { wunderlust: { type: 'http', url: URL } } }));
  await main(['--client', 'claude', '--yes', '--uninstall'], s.ctx);
  assert.deepEqual(s.log.ran, [['claude', 'mcp', 'remove', 'wunderlust', '--scope', 'user']]);
});

test('claude CLI: already installed means no command is run', async () => {
  const s = sandbox({ commands: ['claude'] });
  fs.writeFileSync(s.file('.claude.json'), JSON.stringify({ mcpServers: { wunderlust: { type: 'http', url: URL } } }));
  assert.equal(await main(['--client', 'claude', '--yes'], s.ctx), 0);
  assert.equal(s.log.ran.length, 0);
});

test('success prints the next step; dry run and uninstall do not', async () => {
  const s = sandbox();
  fs.mkdirSync(s.file('.cursor'));
  await main(['--dry-run'], s.ctx);
  assert.doesNotMatch(s.text(), /use wunderlust/);
  await main(['--yes'], s.ctx);
  assert.match(s.text(), /use wunderlust/);
  assert.match(s.text(), /connect\?utm_source=github&utm_campaign=guerrilla-init/);
  assert.match(s.text(), /Early Member badge while spots last/);
});

test('nothing detected gives a helpful message and exit code 1', async () => {
  const s = sandbox();
  assert.equal(await main([], s.ctx), 1);
  assert.match(s.text(), /--client/);
});

test('--check sends one initialize request and reads a streamed answer', async () => {
  const s = sandbox();
  const calls = [];
  const fake = async (url, init) => {
    calls.push([url, JSON.parse(init.body).method]);
    const msg = { jsonrpc: '2.0', id: 1, result: { protocolVersion: '2025-03-26', serverInfo: { name: 'wunderlust', version: '9.9' } } };
    return { ok: true, status: 200, text: async () => `event: message\ndata: ${JSON.stringify(msg)}\n\n` };
  };
  assert.equal(await check(s.ctx, fake), 0);
  assert.deepEqual(calls, [[URL, 'initialize']]);
  assert.match(s.text(), /wunderlust 9.9 answered initialize/);
  const bad = async () => ({ ok: false, status: 500, text: async () => 'nope' });
  assert.equal(await check(s.ctx, bad), 1);
});

test('only cli.js can reach the network, and only inside check()', () => {
  const read = (f) => fs.readFileSync(new globalThis.URL(`../src/${f}`, import.meta.url), 'utf8');
  for (const f of ['clients.js', 'json.js', 'toml.js']) assert.doesNotMatch(read(f), /fetch|node:https?|node:net/);
  assert.doesNotMatch(read('cli.js'), /node:https?|node:net/);
});

test('--version prints the package version and --help prints usage', async () => {
  const s = sandbox();
  assert.equal(await main(['--version'], s.ctx), 0);
  assert.match(s.text(), /^\d+\.\d+\.\d+$/m);
  assert.equal(await main(['--help'], s.ctx), 0);
  assert.match(s.text(), /--uninstall/);
});
