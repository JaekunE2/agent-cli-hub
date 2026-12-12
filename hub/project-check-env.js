'use strict';

const path = require('node:path');
const fs = require('node:fs');

// Worktrees do not include ignored dependencies. The root project may run
// npm --prefix hub test, so resolve the package itself, not its parent.
// Never change the caller's environment or install packages in a checkout.
function testEnv(cwd, source, command) {
  if (!source || source === cwd || !['npm', 'npm.cmd'].includes(command.cmd)) return {};
  const prefix = command.args[0] === '--prefix' ? command.args[1] : '';
  const original = path.join(source, prefix);
  const copy = path.join(cwd, prefix);
  const modules = path.join(original, 'node_modules');
  const read = file => {
    if (!fs.existsSync(file)) return null;
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.size > 5_000_000 || path.relative(file, fs.realpathSync.native(file))) throw new Error();
    return fs.readFileSync(file);
  };
  try {
    if (fs.existsSync(path.join(copy, 'node_modules')) || !fs.lstatSync(modules).isDirectory()) return {};
    for (const name of ['package.json','package-lock.json','npm-shrinkwrap.json','pnpm-lock.yaml','yarn.lock']) {
      const a = read(path.join(original, name));
      const b = read(path.join(copy, name));
      if (!a && !b && name !== 'package.json') continue;
      if (!a || !b || !a.equals(b)) return {};
    }
    return { NODE_PATH: [modules, process.env.NODE_PATH].filter(Boolean).join(path.delimiter) };
  } catch { return {}; }
}

module.exports = { testEnv };
