'use strict';
const gzip = require('node:util').promisify(require('node:zlib').gzip);

// Only self-contained scripts whose public entry points can be awaited.
const onDemand = new Map([
  ['/git-review-ui.js', ['showEditOverlaps','mountGitReviewPanel','openSessionGit']],
  ['/project-floorplan.js', ['projectFloorplan','renderFloorplanInto','renderStandaloneFloorplan']],
  ['/vault.js', ['viewVault']],
  ['/app-store-ui.js', ['viewAppStore']],
  ['/relay-ui.js', ['openCHBookRelayDrawer']],
  ['/automation-ui.js', ['openAutomationDrawer']],
  ['/backup-ui.js', ['openSettingsBackupDrawer']],
  ['/compare-ui.js', ['openCompareDrawer']],
]);

module.exports = function createBundles({ cache, store, log, gzipMin, disk, isCurrent = () => true }) {
  const pending = new Map();
  return function build(kind, release) {
    if (!release) return null;
    const key = `bundle:${kind}:${release.revision}`;
    const cached = cache.get(key) || pending.get(key);
    if (cached) return cached;
    const task = pack(kind, release, key).finally(() => pending.delete(key));
    pending.set(key, task);
    return task;
  };

  async function pack(kind, { html: indexHtml, assets, revision }, cacheKey) {
    const tagRe = kind === 'js'
      ? /<script\s+src="(\/[^"?#]+\.js)(?:\?[^"]*)?"\s*><\/script>/gi
      : /<link\s+rel="stylesheet"\s+href="(\/[^"?#]+\.css)(?:\?[^"]*)?"\s*>/gi;
    const routes = [];
    for (const m of indexHtml.matchAll(tagRe)) routes.push(m[1]);
    if (!routes.length) return null;
    const parts = [];
    for (const route of routes) {
      let src = assets.get(route)?.text;
      if (src == null) return null;
      if (onDemand.has(route)) {
        src = 'hubLazyView(' + JSON.stringify(route+'?v='+revision) + ',' + JSON.stringify(onDemand.get(route)) + ');';
      }
      parts.push(kind === 'js' ? `/* ${route} */\n${src}\n;` : `/* ${route} */\n${src}`);
    }
    let joined = parts.join('\n');
    let entry;
    const gzipLevel=6;
    try {
      const esbuild = require('esbuild');
      const options = { loader: kind, minify: true, target: 'es2020', legalComments: 'none' };
      entry = disk?.(kind, joined, {...options,gzipLevel}, esbuild.version);
      const hit = await entry?.read();
      if (hit) return store(cacheKey, hit.buf, true, hit.gz);
      const transformed = await esbuild.transform(joined, options);
      if (transformed?.code && transformed.code.length < joined.length) joined = transformed.code;
    } catch (err) {
      entry = null;
      log(`bundle-minify:${kind}`, err);
    }
    const buf = Buffer.from(joined);
    const gz = buf.length >= gzipMin ? await gzip(buf, { level: gzipLevel }) : null;
    if (gz && isCurrent(revision)) await entry?.save(gz, () => isCurrent(revision));
    return store(cacheKey, buf, true, gz);
  }
};
