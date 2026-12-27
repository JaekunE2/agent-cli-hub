'use strict';

const fs = require('node:fs');
const { readWorkspaceFile } = require('./code-workspace');
const { redactSecrets } = require('./ai-delegation');

const str = { type: 'string' };
const schema = (properties, required) => ({ type: 'object', properties, required });

function localReadTools(root, checkedPath) {
  return {
    file_info: [({ path }) => {
      const { full, rel } = checkedPath(path);
      const stat = fs.statSync(full, { throwIfNoEntry: false });
      if (!stat) return { path: rel, exists: false };
      return { path: rel, exists: true, kind: stat.isDirectory() ? 'directory' : stat.isFile() ? 'file' : 'other',
        size: stat.size, modifiedAt: stat.mtime.toISOString() };
    }, 'Check whether a workspace path exists and get its kind, size and modification date.', schema({ path: str }, ['path'])],
    read_files: [({ paths, max_lines = 80 }) => {
      if (!Array.isArray(paths) || paths.length < 1 || paths.length > 5 ||
          !Number.isInteger(max_lines) || max_lines < 1 || max_lines > 160) throw new Error('Provide 1 to 5 paths and 1 to 160 lines per file');
      return { files: paths.map(input => {
        try {
          const { rel } = checkedPath(input);
          const { content } = readWorkspaceFile(root, rel);
          const lines = content.split(/\r?\n/);
          const excerpt = lines.slice(0, max_lines).join('\n');
          return { path: rel, text: redactSecrets(excerpt.slice(0, 1800)),
            truncated: lines.length > max_lines || excerpt.length > 1800 };
        } catch { return { path: typeof input === 'string' ? input.slice(0, 260) : '', error: 'File is unavailable for workspace reading' }; }
      }) };
    }, 'Read up to five workspace text files. Omit max_lines for 80 lines, at most 160 lines and 1800 characters per file.', schema({
      paths: { type: 'array', items: str, minItems: 1, maxItems: 5 }, max_lines: { type: 'integer', minimum: 1, maximum: 160 },
    }, ['paths'])],
  };
}

module.exports = { localReadTools };
