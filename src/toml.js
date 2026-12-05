// Tiny, careful TOML editing for one table: [mcp_servers.<name>].
// We never rewrite the whole file. We only append or cut one block, line by line,
// so comments and every other server stay exactly as they were.

const HEADER = /^\s*\[\[?([^\]]*)\]\]?\s*(#.*)?$/;

function split(text) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  return { eol, lines: text.split(/\r?\n/) };
}

function norm(key) {
  return key.replace(/\s+/g, '').replace(/["']/g, '');
}

/**
 * Look for an existing entry.
 * Returns { state: 'none' } when it is not there,
 *         { state: 'table', start, end, url } for a plain [mcp_servers.<name>] table,
 *         { state: 'other' } for any other spelling (inline table, dotted keys,
 *         sub-tables). We do not edit those.
 */
export function findEntry(text, name) {
  const { lines } = split(text);
  const target = `mcp_servers.${name}`;
  const dotted = new RegExp(`^\\s*mcp_servers\\s*\\.\\s*["']?${name}["']?\\s*[.=]`);
  const bare = new RegExp(`^\\s*["']?${name}["']?\\s*[.=]`);
  let current = '';
  let start = -1;
  let end = -1;
  let other = false;
  for (let i = 0; i < lines.length; i++) {
    const h = HEADER.exec(lines[i]);
    if (h) {
      current = norm(h[1]);
      if (current === target) {
        if (start === -1) start = i;
        else other = true;
      } else if (current.startsWith(`${target}.`)) {
        other = true;
      }
      if (start !== -1 && end === -1 && i > start) end = i;
      continue;
    }
    if (/^\s*(#|$)/.test(lines[i])) continue;
    if (current === '' && (dotted.test(lines[i]) || (/^\s*mcp_servers\s*=/.test(lines[i]) && lines[i].includes(name)))) other = true;
    if (current === 'mcp_servers' && bare.test(lines[i])) other = true;
  }
  if (other) return { state: 'other' };
  if (start === -1) return { state: 'none' };
  if (end === -1) end = lines.length;
  while (end > start + 1 && lines[end - 1].trim() === '') end--;
  const body = lines.slice(start + 1, end).join('\n');
  const m = /^\s*url\s*=\s*["']([^"']*)["']/m.exec(body);
  return { state: 'table', start, end, url: m ? m[1] : null };
}

export function addEntry(text, name, url) {
  const { eol } = split(text);
  const block = `[mcp_servers.${name}]${eol}url = "${url}"${eol}`;
  if (text.trim() === '') return block;
  const body = text.endsWith('\n') ? text : text + eol;
  return `${body}${eol}${block}`;
}

export function removeEntry(text, name) {
  const found = findEntry(text, name);
  if (found.state !== 'table') return text;
  const { eol, lines } = split(text);
  let { start } = found;
  if (start > 0 && lines[start - 1].trim() === '') start--;
  // keep the line break that follows the block, if the file had one
  lines.splice(start, found.end - start);
  const out = lines.join(eol);
  return out.trim() === '' ? '' : out;
}
