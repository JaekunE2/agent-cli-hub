'use strict';

const fs = require('node:fs');
const path = require('node:path');

const MAX_IMAGE_BYTES = 12_000_000;
const types = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.heic': 'image/heic', '.heif': 'image/heif' };
const validHeader = {
  'image/png': data => data.subarray(0, 8).toString('hex') === '89504e470d0a1a0a',
  'image/jpeg': data => data.subarray(0, 3).toString('hex') === 'ffd8ff',
  'image/webp': data => data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP',
  'image/heic': data => data.toString('ascii', 4, 8) === 'ftyp',
  'image/heif': data => data.toString('ascii', 4, 8) === 'ftyp',
};
const inside = (root, file) => {
  const rel = path.relative(root, file);
  return rel && rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
};

function createGeminiImages(baseDir) {
  const uploads = path.join(baseDir, 'uploads');
  const resolve = (file, cwd) => {
    if (typeof file !== 'string' || !path.isAbsolute(file)) return null;
    const mimeType = types[path.extname(file).toLowerCase()];
    const root = [uploads, cwd].find(dir => dir && inside(dir, file));
    if (!mimeType || !root) return null;
    try {
      const safePath = fs.realpathSync(file);
      if (!inside(fs.realpathSync(root), safePath)) return null;
      const stat = fs.statSync(safePath);
      return stat.isFile() && stat.size > 0 && { path: file, safePath, mimeType, size: stat.size, name: path.basename(file) };
    } catch { return null; }
  };

  function split(text) {
    const attachments = [];
    const trimmed = text.replace(/"([^"\r\n]+)"|(?:^|(?<=\s))([a-z]:[\\/][^\s"]+)/gi, (match, quoted, bare) => {
      const found = resolve(quoted || bare);
      if (!found) return match;
      attachments.push({ path: found.path, name: found.name });
      return '';
    }).trim();
    return { text: trimmed, attachments };
  }

  function input(text, paths, cwd) {
    if (!Array.isArray(paths) || paths.length > 20) throw new Error('이미지는 한 번에 최대 20개까지 첨부할 수 있습니다.');
    const splitText = split(text);
    const attachments = new Map(splitText.attachments.map(item => [item.path, item]));
    for (const file of paths) {
      const image = resolve(file, cwd);
      if (!image) throw new Error('첨부할 이미지를 찾을 수 없습니다. 파일 선택으로 다시 첨부하세요.');
      attachments.set(image.path, { path: image.path, name: image.name });
    }
    if (attachments.size > 20) throw new Error('이미지는 한 번에 최대 20개까지 첨부할 수 있습니다.');
    return { text: splitText.text, attachments: [...attachments.values()] };
  }

  function read(image) {
    if (!image || image.size > MAX_IMAGE_BYTES) return null;
    const fd = fs.openSync(image.safePath, 'r');
    try {
      const data = Buffer.alloc(image.size);
      const size = fs.readSync(fd, data, 0, data.length);
      return size === data.length && validHeader[image.mimeType](data) ? data : null;
    } finally { fs.closeSync(fd); }
  }

  function toWire(contents, cwd) {
    let bytes = 0;
    return contents.map(({ attachments, origin, ...content }) => ({
      ...content,
      parts: [...(content.parts || []), ...(attachments || []).map(item => {
        const image = resolve(item.path, cwd);
        if (!image) throw new Error('대화에 첨부된 이미지를 찾을 수 없습니다.');
        bytes += image.size;
        if (bytes > MAX_IMAGE_BYTES) throw new Error('이 대화의 이미지 용량이 12MB를 초과합니다.');
        const data = read(image);
        if (!data) throw new Error('첨부 이미지의 파일 형식을 확인하세요.');
        return { inlineData: { mimeType: image.mimeType, data: data.toString('base64') } };
      })],
    }));
  }
  return { input, resolve, read, split, toWire };
}

module.exports = { createGeminiImages, MAX_IMAGE_BYTES };
