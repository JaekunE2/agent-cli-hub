'use strict';

const invalid = message => Object.assign(new Error(message), { code: 'TOOL_ARGUMENTS' });

function normalizeLocalToolArgs(name, raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  if (name === 'run_command' || name === 'exec') {
    const args = { ...raw };
    for (const field of ['command', 'executable', 'script', 'cmd', 'args', 'arguments', 'cwd']) {
      if (args[field] === null) delete args[field];
    }
    return args;
  }
  if (name === 'search' || name === 'print_tree') {
    const args = { ...raw };
    for (const field of ['cwd', 'directory', 'path', 'file_path']) {
      if (args[field] === null || (typeof args[field] === 'string' && !args[field].trim())) delete args[field];
    }
    return args;
  }
  if (!['read_file', 'open_file'].includes(name)) return raw;
  const args = { ...raw };
  for (const key of ['line', 'start_line', 'line_start', 'line_end', 'end_line', 'head', 'tail', 'max_lines']) {
    if (args[key] === null) delete args[key];
    if (typeof args[key] === 'string' && /^\d+$/.test(args[key])) args[key] = Number(args[key]);
  }
  if (args.line !== undefined) {
    if ([args.start_line, args.line_start].some(value => value !== undefined && value !== args.line)) throw invalid('Conflicting line and start_line');
    args.start_line = args.line;
    delete args.line;
    if (args.max_lines === undefined && args.line_end === undefined && args.end_line === undefined && args.head === undefined && args.tail === undefined) args.max_lines = 1;
  }
  const end = args.line_end ?? args.end_line;
  if (end !== undefined) normalizeReadEnd(args, end);
  const start = args.start_line ?? args.line_start;
  // Equivalent requests for the first N lines can be expressed in either format.
  if (args.tail === undefined && Number.isSafeInteger(args.head) && args.head > 0 && args.head <= 1000
    && (start === undefined || start === 1) && (args.start_line === undefined || args.line_start === undefined || args.start_line === args.line_start)
    && (args.max_lines === undefined || args.max_lines === args.head)) {
    delete args.start_line;
    delete args.line_start;
    delete args.max_lines;
  }
  return args;
}

function normalizeReadEnd(args, end) {
  if (args.line_end !== undefined && args.end_line !== undefined && args.line_end !== args.end_line) throw invalid('Conflicting end lines');
  const start = args.start_line ?? args.line_start ?? 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 1 || end < start || end - start >= 1000) {
    throw invalid('Read range must contain 1 to 1000 lines with end >= start');
  }
  const count = end - start + 1;
  if (args.max_lines !== undefined && args.max_lines !== count) throw invalid('Conflicting max_lines and end line');
  delete args.line_end;
  delete args.end_line;
  args.max_lines = count;
}

module.exports = { normalizeLocalToolArgs };
