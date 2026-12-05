// Safe edits for JSON config files that hold { "mcpServers": { ... } }.
// We parse strictly. If a file is not plain JSON we stop and leave it alone.

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export function parse(text, file) {
  if (text.trim() === '') return {};
  let obj;
  try {
    obj = JSON.parse(text);
  } catch (e) {
    throw new Error(`${file} is not plain JSON (${e.message}), so I will not touch it.`);
  }
  if (!isObj(obj)) throw new Error(`${file} does not hold a JSON object, so I will not touch it.`);
  if (obj.mcpServers !== undefined && !isObj(obj.mcpServers)) {
    throw new Error(`"mcpServers" in ${file} is not an object, so I will not touch it.`);
  }
  return obj;
}

export function getServer(obj, name) {
  return obj.mcpServers ? obj.mcpServers[name] : undefined;
}

function indentOf(text) {
  const m = /^([ \t]+)"/m.exec(text);
  return m ? m[1] : 2;
}

export function serialize(obj, original) {
  return JSON.stringify(obj, null, indentOf(original)) + '\n';
}

export function withServer(obj, name, entry) {
  return { ...obj, mcpServers: { ...(obj.mcpServers || {}), [name]: entry } };
}

export function withoutServer(obj, name) {
  const { [name]: _gone, ...rest } = obj.mcpServers || {};
  return { ...obj, mcpServers: rest };
}
