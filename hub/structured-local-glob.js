'use strict';

// Match *, ?, and whole-segment ** without an external process or regex backtracking.
function globMatcher(pattern) {
  const parts = pattern.replaceAll('\\', '/').replace(/^\.\//, '').split('/');
  if (parts.some(part => !part || part === '..' || /[:\[\]{}]/.test(part))) {
    throw new Error('Use a relative glob with *, ?, or **');
  }
  const matchPart = (glob, name) => {
    let g = 0, n = 0, star = -1, retry = 0;
    while (n < name.length) {
      if (glob[g] === '?' || glob[g] === name[n]) { g++; n++; }
      else if (glob[g] === '*') { star = g++; retry = n; }
      else if (star >= 0) { g = star + 1; n = ++retry; }
      else return false;
    }
    return /^\**$/.test(glob.slice(g));
  };
  return file => {
    const names = file.split('/');
    if (parts.length === 1 && parts[0] !== '**') return matchPart(parts[0], names.at(-1));
    let reachable = new Set([0]);
    for (const part of parts) {
      if (part === '**') {
        const start = Math.min(...reachable);
        reachable = new Set(names.map((_, index) => index).slice(start).concat(names.length));
      } else {
        reachable = new Set([...reachable].filter(i => i < names.length && matchPart(part, names[i])).map(i => i + 1));
        if (!reachable.size) return false;
      }
    }
    return reachable.has(names.length);
  };
}

module.exports = { globMatcher };
