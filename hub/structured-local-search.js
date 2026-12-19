'use strict';

const fs = require('node:fs');
const { assertInsideRoot, normalizeRoot, searchWorkspaceCode, SKIP_DIRS } = require('./code-workspace');
const { findFiles } = require('./code-workspace-file-search');
const { redactSecrets } = require('./ai-delegation');
const { globMatcher } = require('./structured-local-glob');
const { localReadTools } = require('./structured-local-read-tools');

const privateEntry = /^(?:[.]trash|[.]codex|[.]claude|[.]ssh|[.]aws|[.]agent-cli-hub|[.]env(?:[.]|$)|[.]token|[.]npmrc|[.]pypirc|credentials(?:[.]|$)|secrets?(?:[.]|$)|id_(?:rsa|ed25519)(?:[.]|$))/i;
const str = { type: 'string' };
const schema = (properties, required) => ({ type: 'object', properties, required });

function checkedTerm(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 160 || /[\x00-\x1f]/.test(value)) {
    throw Object.assign(new Error('Enter single-line text of 1 to 160 characters'), { code: 'TOOL_ARGUMENTS' });
  }
  return value.trim();
}

function localSearchTools(cwd, signal, directory) {
  const root = normalizeRoot(cwd);
  const allowPath = relative => {
    if (relative.split('/').some(entry => privateEntry.test(entry) || SKIP_DIRS.has(entry.toLowerCase())) ||
        /(?:^|\/)(?:hub\/)?(?:data\/(?:project-prompts|structured-chat|gemini-chat)|uploads)(?:\/|$)/i.test(relative) ||
        /\.(?:pem|pfx|p12|key)$/i.test(relative)) return false;
    try { assertInsideRoot(root, relative); return true; } catch { return false; }
  };
  const checkedPath = value => {
    if (typeof value !== 'string' || !value.trim() || value.length > 512 || /[\x00-\x1f]/.test(value)) {
      throw Object.assign(new Error('Enter a workspace path'), { code: 'TOOL_ARGUMENTS' });
    }
    const target = assertInsideRoot(root, value);
    if (!allowPath(target.rel)) throw new Error('Path is unavailable: use an accessible source path in the workspace. Private and internal Hub files are excluded.');
    return target;
  };
  const fold = value => process.platform === 'win32' ? value.toLowerCase() : value;
  const match = value => globMatcher(fold(checkedTerm(value)));
  const tools = {
    ...localReadTools(root, checkedPath),
    glob: [async ({ pattern }) => {
      const matches = match(pattern);
      return { files: await findFiles(root, '', signal, { allowPath, matchFile: file => matches(fold(file)), maxResults: 50 }) };
    }, 'List up to 50 workspace files matching a relative glob such as src/**/*.js.', schema({ pattern: str }, ['pattern'])],
    find: [async ({ query }) => ({ files: await findFiles(root, checkedTerm(query), signal, { allowPath }) }),
      'Find files by name or relative path inside the selected workspace. Returns up to 12 relative paths.', schema({ query: str }, ['query'])],
    search: [async ({ query, directory = '.', glob, max_results = 30 }) => {
      const { full, rel } = checkedPath(directory);
      const stat = fs.statSync(full, { throwIfNoEntry: false });
      if (!stat?.isDirectory() && !stat?.isFile()) throw Object.assign(new Error('Search path does not exist'), { code: 'TOOL_NOT_FOUND' });
      const scope = fold(rel);
      const within = file => !scope || file === scope || file.startsWith(scope + '/') || scope.startsWith(file + '/');
      const matchesGlob = glob === undefined ? null : match(glob);
      const limit = Math.min(max_results, 30);
      const { matches, truncated } = await searchWorkspaceCode(root, checkedTerm(query), {
        allowPath: file => within(fold(file)) && allowPath(file),
        matchFile: file => (!stat.isFile() || fold(file) === scope) && (!matchesGlob || matchesGlob(fold(file))),
        signal, maxResults: limit,
      });
      return { matches: matches.slice(0, limit).map(hit => ({ ...hit, text: redactSecrets(hit.text) })),
        truncated: truncated || matches.length > limit };
    }, 'Search for literal text. Optionally restrict to a file, directory or workspace-relative glob. Returns up to 30 matches.', schema({
      query: str, directory: str, glob: str, max_results: { type: 'integer', minimum: 1 },
    }, ['query'])],
  };
  if (!directory) return tools;
  return Object.fromEntries(Object.entries(tools).map(([name, [call, description, shape]]) => [name, [
    ({ cwd: selected, ...args }) => {
      if (!selected) return call(args);
      let rootOverride;
      try { rootOverride = directory(selected); }
      catch (error) {
        if (error.code !== 'TOOL_NOT_FOUND') throw error;
        if (name === 'find') throw Object.assign(new Error('Find cwd must be an existing folder. Omit cwd for the current workspace and put the file name in query.'), { code: error.code });
        if (name !== 'search') throw error;
        if ((args.directory === undefined || args.directory === '.') &&
            fs.statSync(checkedPath(selected).full, { throwIfNoEntry: false })?.isFile()) {
          return call({ ...args, directory: selected });
        }
        throw Object.assign(new Error('Search cwd must be an existing workspace folder. Put the file path in directory or file_path.'), { code: error.code });
      }
      return localSearchTools(rootOverride, signal)[name][0](args);
    },
    description + ' Omit cwd for the current workspace. Use cwd only for an existing folder.' +
      (name === 'search' ? ' To search one file, pass file_path or directory with that file path.' : ''),
    { ...shape, properties: { ...shape.properties, cwd: str } },
  ]]));
}

module.exports = { localSearchTools };
