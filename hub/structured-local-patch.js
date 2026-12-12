'use strict';

const path = require('node:path');
const { assertInsideRoot } = require('./code-workspace');
const { invoke } = require('./structured-local-command');
const { codexToGit } = require('./structured-local-codex-patch');
const { recoverPatchArgs } = require('./structured-local-tool-args');

function workspacePatchTool(root, signal, directory = () => root) {
  return [async ({ patch, input, cwd: requestedCwd }) => {
    const cwd = directory(requestedCwd);
    patch = patch ?? input;
    const checked = (file, absoluteAllowed = false) => {
      if (/[{}"\x00-\x1f]| => /.test(file) || (!absoluteAllowed && path.isAbsolute(file)) || file.split(/[\\/]/).some(part => part.toLowerCase() === '.git')) {
        throw new Error('Path is unavailable for patching');
      }
      return assertInsideRoot(cwd, file);
    };
    if (typeof patch !== 'string' || !patch.trim() || patch.length > 64_000) {
      throw Object.assign(new Error('Provide a Git unified diff or Begin Patch block up to 64000 characters'), { code: 'TOOL_ARGUMENTS' });
    }
    patch = recoverPatchArgs(patch)?.patch || patch;
    const fenced = /^\s*```(?:diff|patch)?[ \t]*\r?\n([\s\S]*?)\r?\n```\s*$/i.exec(patch);
    if (fenced) patch = fenced[1] + '\n';
    const codexStyle = patch.trimStart().startsWith('*** Begin Patch');
    if (codexStyle) patch = codexToGit(patch.trimStart(), file => checked(file, true));
    if (!/^diff --git /m.test(patch) && !/^--- [^\r\n]+\r?\n\+\+\+ [^\r\n]+\r?\n@@ /m.test(patch)) {
      throw Object.assign(new Error('Provide a unified diff with --- / +++ headers and @@ hunks, or a complete *** Begin Patch / *** End Patch block.'), { code: 'TOOL_ARGUMENTS' });
    }
    if (/^(?:rename |copy |deleted file mode|\+\+\+ \/dev\/null(?:\s|$)|(?:new file mode|new mode) (?!100(?:644|755)\s*$))/m.test(patch)) {
      throw Object.assign(new Error('Patch must edit or add regular text files; whole-file removal and rename are not supported'), { code: 'TOOL_ARGUMENTS' });
    }
    // Ask Git for the paths it parsed, then apply the same diff only inside this root.
    const env = { ...process.env, GIT_CEILING_DIRECTORIES: path.dirname(cwd) };
    for (const key of ['GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE', 'GIT_PREFIX']) delete env[key];
    const opt = { input: patch, env, timeout: 10000 };
    const gitApply = ['-c', 'core.autocrlf=false', '-c', 'core.quotePath=false', 'apply'];
    const parsed = await invoke(cwd, signal, 'git', [...gitApply, '--numstat', '--no-index', '-'], { ...opt, rawStdout: true });
    if (!parsed.ok || !parsed.stdout.trim() || parsed.stdout.length >= 6000) throw Object.assign(new Error('Git could not parse the patch: ' + parsed.stderr + '\nUse a complete diff with valid hunk line counts, or read_file then edit_file for exact replacement.'), { code: 'TOOL_ARGUMENTS' });
    const touched = new Set();
    for (const line of parsed.stdout.trimEnd().split(/\r?\n/)) {
      const file = /^\d+\t\d+\t([^\t]+)$/.exec(line)?.[1];
      if (!file || /[{}"\x00-\x1f]| => /.test(file) || path.isAbsolute(file) || file.split(/[\\/]/).some(part => part.toLowerCase() === '.git')) {
        throw new Error('Patch contains an unsupported path or rename');
      }
      touched.add(checked(file).rel);
    }
    signal.throwIfAborted();
    const result = await invoke(cwd, signal, 'git', [...gitApply, '--no-index', ...(codexStyle ? ['--unidiff-zero'] : []), '-'], opt);
    if (!result.ok) throw new Error('Patch was not applied: ' + (result.stderr || result.failure || result.exitCode) + '\nRead the current file before regenerating the patch.');
    return { applied: true, files: [...touched] };
  }, 'Apply a Git unified diff or a Begin Patch block with Update File / Add File. Use cwd to select the working folder. Git diff paths are relative to cwd. Begin Patch accepts absolute paths within cwd.', {
    type: 'object', properties: { patch: { type: 'string' }, cwd: { type: 'string' } }, required: ['patch'],
  }];
}

module.exports = { workspacePatchTool };
