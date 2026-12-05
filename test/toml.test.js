import test from 'node:test';
import assert from 'node:assert/strict';
import { findEntry, addEntry, removeEntry } from '../src/toml.js';

const URL = 'https://wunderlust.xyz/api/mcp';

test('adds to an empty file', () => {
  assert.equal(addEntry('', 'wunderlust', URL), `[mcp_servers.wunderlust]\nurl = "${URL}"\n`);
});

test('appends without touching other servers or comments', () => {
  const before = '# my config\nmodel = "x"\n\n[mcp_servers.other]\ncommand = "npx"\nargs = ["-y", "thing"] # keep me\n';
  const after = addEntry(before, 'wunderlust', URL);
  assert.ok(after.startsWith(before));
  assert.equal(findEntry(after, 'wunderlust').url, URL);
  assert.equal(findEntry(after, 'other').state, 'table');
});

test('add then remove gives back the original text', () => {
  for (const before of ['', 'a = 1\n', 'a = 1', '[x]\ny = 2\n\n[z]\nw = 3\n', 'a = 1\r\n[b]\r\nc = 2\r\n']) {
    assert.equal(removeEntry(addEntry(before, 'wunderlust', URL), 'wunderlust'), before === 'a = 1' ? 'a = 1\n' : before);
  }
});

test('removes only our table when it sits in the middle', () => {
  const text = `[a]\nx = 1\n\n[mcp_servers.wunderlust]\nurl = "${URL}"\n\n[b]\ny = 2\n`;
  assert.equal(removeEntry(text, 'wunderlust'), '[a]\nx = 1\n\n[b]\ny = 2\n');
});

test('detects an existing entry with a different url', () => {
  const found = findEntry('[mcp_servers.wunderlust]\nurl = "https://example.com/mcp"\n', 'wunderlust');
  assert.equal(found.state, 'table');
  assert.equal(found.url, 'https://example.com/mcp');
});

test('quoted names and spaces in headers are recognised', () => {
  assert.equal(findEntry(`[ mcp_servers."wunderlust" ]\nurl = "${URL}"\n`, 'wunderlust').state, 'table');
});

test('other spellings are reported, not edited', () => {
  assert.equal(findEntry('mcp_servers.wunderlust.url = "x"\n', 'wunderlust').state, 'other');
  assert.equal(findEntry('[mcp_servers]\nwunderlust = { url = "x" }\n', 'wunderlust').state, 'other');
  assert.equal(findEntry('[mcp_servers.wunderlust.env]\nA = "1"\n', 'wunderlust').state, 'other');
  const t = 'mcp_servers = { wunderlust = { url = "x" } }\n';
  assert.equal(removeEntry(t, 'wunderlust'), t);
});

test('a similarly named server is not ours', () => {
  assert.equal(findEntry('[mcp_servers.wunderlust-beta]\nurl = "x"\n', 'wunderlust').state, 'none');
});
