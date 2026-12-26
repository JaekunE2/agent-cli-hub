'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { buildBundle } = require('./ui-bundle');

module.exports = function uiRelease({ root, routes, i18n, pageTags, onChange }) {
  const watchers = new Map();
  let current, previous, issue = '', timer;
  function failure(e) {
    const asset = /^\/[\w./-]*$/.test(e.asset) ? e.asset : '/';
    return asset + ' (' + (e.code || 'INVALID') + ')';
  }
  function refresh() {
    let error = '';
    const before = current?.revision;
    try {
      const excluded = new Set();
      for (;;) {
        const files = new Map();
        const tags = pageTags(files, excluded);
        for (const file of files.values()) watch(path.dirname(file));
        try {
          const candidate = buildBundle(root, routes, i18n, tags, current, files);
          if (candidate.revision !== before) previous = current;
          current = candidate;
          break;
        } catch (e) {
          // A new broken plugin must not take down a cold start.
          if (!files.has(e.asset) || current?.assets.has(e.asset)) throw e;
          const id = e.asset.split('/')[2];
          if (excluded.has(id)) throw e;
          excluded.add(id);
          error = failure(e);
        }
      }
    } catch (e) {
      error = failure(e);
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
  function watch(dir) {
    if (watchers.has(dir)) return;
    try {
      const watcher = fs.watch(dir, { persistent:false }, (_, name) => {
        if (!name || /\.(?:js|css|html)$/i.test(name)) changed();
      });
      watchers.set(dir, watcher);
      watcher.on('error', () => { watcher.close(); watchers.delete(dir); });
    } catch { /* A new page request also checks disk, including on network drives. */ }
  }
  watch(path.join(root, 'public'));
  refresh();
  function snapshot(version) {
    return version && previous?.revision === version ? previous : current;
  }
  return {
    refresh, snapshot,
    text(url, version) {
      if (url === '/') return refresh()?.html;
      return snapshot(version)?.assets.get(url)?.text;
    },
    close() {
      clearTimeout(timer);
      for (const watcher of watchers.values()) watcher.close();
      watchers.clear();
    }
  };
};
