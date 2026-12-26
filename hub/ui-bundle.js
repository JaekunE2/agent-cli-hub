'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { Script } = require('node:vm');

// Only registered public routes and the enabled plugins' declared UI files.
function buildBundle(root, routes, i18n, tags, current, plugins = new Map()) {
  const language = i18n.language();
  const hash = createHash('sha256').update(language).update(tags);
  const assets = new Map();
  function read(url) {
    if (assets.has(url)) return assets.get(url).text;
    try {
      const plugin = plugins.get(url);
      if (!plugin && !Object.hasOwn(routes, url)) throw Error('UNREGISTERED');
      const file = plugin || path.join(root, routes[url]);
      const stat = fs.statSync(file);
      const dict = plugin && language === 'en' && url.endsWith('.js')
        ? path.join(path.dirname(file), 'i18n', 'en.json') : null;
      const translated = dict && fs.statSync(dict, {throwIfNoEntry:false})?.mtimeMs;
      const stamp = [file, language, stat.ino, stat.size, stat.mtimeMs, stat.ctimeMs, translated].join('/');
      let part = current?.assets.get(url);
      if (!part || part.stamp !== stamp) {
        const localize = plugin ? dict : routes[url].startsWith('public/');
        const text = (localize ? i18n.forFile(file, dict) : null) ?? fs.readFileSync(file, 'utf8');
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
  const index = read('/').replace('<!--plugins-->', () => tags);
  for (const m of index.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)\s*=\s*["'](\/[^"'?#]+?\.(?:js|css))(?:[?#][^"']*)?["']/gi)) read(m[1]);
  if (!assets.has('/app.js') || !assets.has('/styles.css') || !index.includes('</html>')) {
    throw Object.assign(Error('Incomplete UI index'), { asset: '/', code: 'INCOMPLETE' });
  }
  const revision = hash.digest('hex').slice(0,16);
  const html = index.replace(/((?:src|href)="\/[^"?]+\.(?:css|js))"/g, '$1?v=' + revision + '"');
  return { revision, assets, html };
}

module.exports = { buildBundle };
