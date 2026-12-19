'use strict';

const { execFileSync } = require('node:child_process');

// A fixed empty base lets all benchmark modes start from the very same commit.
module.exports = cwd => {
  const date = '2026-01-01T00:00:00Z';
  const env = { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date };
  const git = (dir, ...args) => execFileSync('git', args, {
    cwd: dir, windowsHide: true, encoding: 'utf8', env: args[0] === 'commit' && args.includes('--allow-empty') ? env : process.env,
  }).trim();
  git(cwd, 'init', '-q');
  git(cwd, 'config', 'user.name', 'Fixture');
  git(cwd, 'config', 'user.email', 'runner@example.invalid');
  git(cwd, 'config', 'commit.gpgSign', 'false');
  git(cwd, 'commit', '--allow-empty', '-qm', 'base');
  return git;
};
