'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const http = require('node:http');
const { randomUUID, createHash } = require('node:crypto');

const mime = { html:'text/html', css:'text/css', js:'text/javascript', mjs:'text/javascript',
  png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', svg:'image/svg+xml', webp:'image/webp',
  woff2:'font/woff2', ico:'image/x-icon', gif:'image/gif' };
const digest = data => createHash('sha256').update(data).digest('hex');

async function asset(root, name) {
  const type = mime[name.split('.').pop().toLowerCase()];
  if (!Object.hasOwn(mime, name.split('.').pop().toLowerCase()) ||
      name.split('/').some(s => !s || /^[. ]|[\\:\0?#]|[. ]$/.test(s) || /^(node_modules|data|uploads)$/i.test(s))) throw Error('제공할 수 없는 경로입니다.');
  const file = path.join(root, name);
  if (path.relative(file, await fs.realpath(file)) || !(await fs.stat(file)).isFile()) throw Error('연결된 경로는 열지 않습니다.');
  return { file, type };
}

async function previewSite(root, entry) {
  root = await fs.realpath(root);
  if (!/\.html$/i.test(entry)) throw Error('HTML 시작 파일을 선택하세요.');
  const { file } = await asset(root, entry);
  const version = digest(await fs.readFile(file));
  const secret = randomUUID();
  const server = http.createServer(async (req, res) => {
    try {
      if (req.method !== 'GET' || req.headers['x-preview'] !== secret) throw Error();
      const name = decodeURIComponent(req.url.split('?')[0].slice(1));
      const found = await asset(root, name);
      const data = await fs.readFile(found.file);
      res.writeHead(200, { 'Content-Type': found.type, 'Cache-Control': 'no-store',
        'Content-Security-Policy': "default-src 'self' data:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; form-action 'none'; frame-src 'none'; object-src 'none'" });
      res.end(data);
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  return { origin, secret, root, entry, file, version, url: origin + '/' + entry.split('/').map(encodeURIComponent).join('/'),
    close: () => server.close() };
}

module.exports = { previewSite, asset, digest };
