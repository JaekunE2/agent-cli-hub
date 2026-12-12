'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { Script } = require('node:vm');

// Serve one checked index and the exact assets it references. Only registered
// public routes are eligible, even when a local edit adds a new script tag.
function buildBundle(root, routes, i18n, tags, current) {
  const hash = createHash('sha256').update(i18n.language()).update(tags);
  const assets = new Map();
  function read(url) {
    if (assets.has(url)) return assets.get(url).text;
    try {
      if (!Object.hasOwn(routes, url)) throw Error('UNREGISTERED');
      const file = path.join(root, routes[url]);
      const stat = fs.statSync(file);
      const stamp = [stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs].join('/');
      let part = current?.assets.get(url);
      if (!part || part.stamp !== stamp) {
        const text = (routes[url].startsWith('public/') ? i18n.forFile(file) : null)
          ?? fs.readFileSync(file, 'utf8');
        if (!text.trim()) throw Error('EMPTY');
        if (url.endsWith('.js')) new Script(text, { filename: url });
        part = { text, stamp, digest: createHash('sha256').update(text).digest() };
      }
      hash.update(url).update(part.digest);
      assets.set(url, part);
      return part.text;
    } catch (err) {
      throw Object.assign(Error('Invalid UI asset'), { asset: url, code: err.code || err.name });
    }
  }
  const index = read('/');
  for (const m of index.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)\s*=\s*["'](\/[^"'?#]+?\.(?:js|css))(?:[?#][^"']*)?["']/gi)) read(m[1]);
  if (!assets.has('/app.js') || !assets.has('/styles.css') || !index.includes('</html>')) {
    throw Object.assign(Error('Incomplete UI index'), { asset: '/', code: 'INCOMPLETE' });
  }
  const revision = hash.digest('hex').slice(0,16);
  const html = index.replace(/((?:src|href)="\/[^"?]+\.(?:css|js))"/g, '$1?v=' + revision + '"')
    .replace('<!--plugins-->', () => tags);
  return { revision, assets, html };
}

module.exports = { buildBundle };
