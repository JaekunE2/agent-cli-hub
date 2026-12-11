'use strict';

const fs = require('node:fs');
const path = require('node:path');

const mimeTypes = { '.png': 'image/png', '.apng': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };
const pathInText = /(?:^|[\s("'`])((?:[a-z]:[\\/]|\/)[^\r\n"<>`]+?\.(?:apng|png|jpe?g|webp|gif))(?=$|[\s)"'`,.;])/gim;
const maxImages = 4, maxBytes = 16 * 1024 * 1024;
const invalid = '이미지를 읽을 수 없습니다. 작업 폴더 안의 파일을 사용하거나 사진을 다시 첨부하세요.';
const inside = (root, file) => {
  const rel = path.relative(root, file);
  return !!rel && rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
};

function resolveImage(cwd, baseDir, file) {
  if (typeof file !== 'string' || !path.isAbsolute(file) || !mimeTypes[path.extname(file).toLowerCase()]) throw new Error(invalid);
  const uploads = baseDir && path.join(baseDir, 'uploads');
  const root = [cwd, uploads].find(dir => dir && inside(dir, file));
  if (!root) throw new Error(invalid);
  const actual = fs.realpathSync(file);
  if (!inside(fs.realpathSync(root), actual)) throw new Error(invalid);
  if (!fs.statSync(actual).isFile() || !mimeTypes[path.extname(actual).toLowerCase()]) throw new Error(invalid);
  return actual;
}

function imageReferences(cwd, baseDir, text, attached = []) {
  if (!Array.isArray(attached)) throw new Error(invalid);
  const mentioned = [...text.matchAll(pathInText)].flatMap(match => {
    try { return [resolveImage(cwd, baseDir, match[1])]; } catch { return []; }
  });
  const paths = [...new Set([...attached, ...mentioned])];
  if (!paths.length) return [];
  if (paths.length > maxImages) throw new Error('이미지는 한 번에 최대 4장까지 보낼 수 있습니다.');
  let resolved;
  try { resolved = [...new Set(paths.map(file => resolveImage(cwd, baseDir, file)))]; }
  catch { throw new Error(invalid); }
  if (resolved.reduce((bytes, file) => bytes + fs.statSync(file).size, 0) > maxBytes) throw new Error('이미지 첨부 용량은 합계 16MiB까지 지원합니다.');
  return resolved;
}

function validSignature(type, buffer) {
  if (type === 'image/png') return buffer.subarray(0, 8).toString('hex') === '89504e470d0a1a0a';
  if (type === 'image/jpeg') return buffer.subarray(0, 3).toString('hex') === 'ffd8ff';
  if (type === 'image/webp') return buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP';
  return /^GIF8[79]a$/.test(buffer.toString('ascii', 0, 6));
}

async function encodeImages(cwd, baseDir, paths) {
  let remaining = maxBytes;
  const images = [];
  for (const file of imageReferences(cwd, baseDir, '', paths)) {
    const handle = await fs.promises.open(file, 'r');
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size > remaining || stat.size < 12) throw new Error(invalid);
      const buffer = Buffer.alloc(stat.size);
      const { bytesRead } = await handle.read(buffer);
      const type = mimeTypes[path.extname(file).toLowerCase()];
      if (bytesRead !== stat.size || !validSignature(type, buffer)) throw new Error(invalid);
      remaining -= bytesRead;
      images.push(`data:${type};base64,${buffer.toString('base64')}`);
    } finally { await handle.close(); }
  }
  return images;
}

module.exports = { imageReferences, encodeImages };
