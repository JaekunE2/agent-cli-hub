'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { buildBundle } = require('./ui-bundle');

module.exports = function uiRelease({ root, routes, i18n, pageTags, onChange }) {
  let current, previous, issue = '', watcher, timer;
  function refresh() {
    let error = '';
    const before = current?.revision;
    try {
      const candidate = buildBundle(root, routes, i18n, pageTags(), current);
      if (candidate.revision !== before) previous = current;
      current = candidate;
    } catch (e) {
      const asset = /^\/[\w./-]*$/.test(e.asset) ? e.asset : '/';
      error = asset + ' (' + (e.code || 'INVALID') + ')';
    }
    if (issue !== error || before !== current?.revision) {
      issue = error;
      onChange({ revision: current?.revision || '', issue });
    }
    return current;
  }
  function changed() {
    clearTimeout(timer);
    timer = setTimeout(refresh, 500);
    timer.unref();
  }
  refresh();
  try {
    watcher = fs.watch(path.join(root, 'public'), { persistent:false }, (_, name) => {
      if (!name || /\.(?:js|css|html)$/i.test(name)) changed();
    });
    watcher.on('error', () => watcher.close());
  } catch { /* A new page request also checks disk, including on network drives. */ }
  return {
    refresh,
    text(url, version) {
      if (url === '/') return refresh()?.html;
      const bundle = version && previous?.revision === version ? previous : current;
      return bundle?.assets.get(url)?.text;
    },
    close() { clearTimeout(timer); watcher?.close(); }
  };
};
