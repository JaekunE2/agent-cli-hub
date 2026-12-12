'use strict';

const { normalizeLocalToolArgs } = require('./structured-local-tool-compat');

const invalid = message => Object.assign(new Error(message), { code: 'TOOL_ARGUMENTS' });
const aliases = {
  list_dir: { directory: 'path' }, open_folder: { directory: 'path' }, print_tree: { directory: 'path' },
  search: { pattern: 'query', file_pattern: 'glob', path: 'directory', file_path: 'directory' }, find: { name: 'query' },
  read_file: { line_start: 'start_line' }, open_file: { line_start: 'start_line' },
  read_files: { files: 'paths' }, write_file: { text: 'content' },
  edit_file: { old_string: 'old_text', new_string: 'new_text' },
  run_command: { executable: 'command', arguments: 'args', cmd: 'script' }, exec: { executable: 'command', arguments: 'args', cmd: 'script' },
  apply_patch: { input: 'patch', diff: 'patch' },
};

function recoverPatchArgs(value) {
  if (typeof value !== 'string' || value.length > 64_000) return;
  const text = value.trim();
  const body = text.replace(/^```(?:bash|sh|diff|patch)?[ \t]*\r?\n([\s\S]*?)\r?\n```$/i, '$1');
  // Recognize one shell wrapper as data. Only its patch body is passed to the validator.
  const wrapper = /^apply_patch[ \t]+<<[ \t]*(?:'([A-Za-z_][\w]*)'|"([A-Za-z_][\w]*)"|([A-Za-z_][\w]*))[ \t]*\r?\n([\s\S]*)$/.exec(body);
  const marker = wrapper && (wrapper[1] || wrapper[2] || wrapper[3]);
  const lines = wrapper?.[4].split(/\r?\n/);
  const patch = lines ? lines.pop() === marker && lines.join('\n') : body;
  if (!patch || !/^\*\*\* Begin Patch\r?\n[\s\S]+\r?\n\*\*\* End Patch$/.test(patch)) return;
  return { patch };
}

function matchesType(value, type) {
  if (type === 'integer') return Number.isSafeInteger(value);
  if (type === 'number') return typeof value === 'number' && Number.isFinite(value);
  if (type === 'array') return Array.isArray(value);
  if (type === 'object') return value !== null && typeof value === 'object' && !Array.isArray(value);
  if (type === 'null') return value === null;
  return typeof value === type;
}

function prepareLocalToolArgs(name, raw, schema) {
  if (name === 'apply_patch') raw = recoverPatchArgs(raw) || raw;
  raw = normalizeLocalToolArgs(name, raw);
  if (!matchesType(raw, 'object')) throw invalid(name + ' expects a JSON object');
  // MCP servers define and validate their own schemas, including nested arguments.
  if (name.startsWith('mcp_')) return raw;
  const fields = aliases[name] || {};
  const properties = schema.properties || {};
  const args = Object.create(null);
  for (const [key, input] of Object.entries(raw)) {
    let value = input;
    const field = Object.hasOwn(fields, key) ? fields[key]
      : key === 'file_path' && Object.hasOwn(properties, 'path') ? 'path' : key;
    if (!Object.hasOwn(properties, field)) throw invalid(name + ' does not accept ' + key + '. Accepted: ' + Object.keys(properties).join(', '));
    // max_lines is an upper bound for a read, not a request to raise the file limit.
    if (name === 'read_files' && field === 'max_lines') {
      if (value === null) continue;
      if (typeof value === 'string' && /^\d+$/.test(value)) value = Number(value);
      const limit = properties[field].maximum;
      if (Number.isSafeInteger(value) && value > limit) value = limit;
    }
    if (Object.hasOwn(args, field) && JSON.stringify(args[field]) !== JSON.stringify(value)) throw invalid('Conflicting values for ' + field);
    const { type, items, minimum, maximum } = properties[field];
    if ((type && ![].concat(type).some(kind => matchesType(value, kind))) ||
        (items?.type && value.some(item => !matchesType(item, items.type))) ||
        (minimum !== undefined && value < minimum) || (maximum !== undefined && value > maximum)) {
      throw invalid(name + '.' + field + ' expects ' + type + (items?.type ? ' of ' + items.type : '') +
        (minimum !== undefined ? ', minimum ' + minimum : '') + (maximum !== undefined ? ', maximum ' + maximum : '') +
        (name === 'read_files' && field === 'max_lines' ? '. Use a JSON number such as 40, or omit max_lines for the default.' : ''));
    }
    args[field] = value;
  }
  for (const field of schema.required || []) if (!Object.hasOwn(args, field)) throw invalid(name + ' requires ' + field);
  if (schema.oneOf && schema.oneOf.filter(option => option.required.every(field => Object.hasOwn(args, field)) &&
      !option.not?.required.every(field => Object.hasOwn(args, field))).length !== 1) {
    throw invalid(name + ' requires exactly one of ' + schema.oneOf.map(option => option.required.join(', ')).join(' or '));
  }
  return args;
}

module.exports = { prepareLocalToolArgs, recoverPatchArgs };
