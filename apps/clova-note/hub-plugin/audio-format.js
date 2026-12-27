'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const MAX_BYTES = 300 * 1024 * 1024;
const EXTENSIONS = new Set(['.m4a', '.mp3', '.aac', '.amr', '.wav']);

function matchesAudioHeader(bytes, ext) {
  if (bytes.length < 12) return false;
  const at = (word, offset = 0) => bytes.toString('ascii', offset, offset + word.length) === word;
  if (ext === '.wav') return (at('RIFF') || at('RF64') || at('RIFX')) && at('WAVE', 8);
  if (ext === '.m4a') return at('ftyp', 4);
  if (ext === '.amr') return at('#!AMR\n') || at('#!AMR-WB\n');
  const sync = bytes[0] === 0xff;
  if (ext === '.mp3') return at('ID3') || (sync && (bytes[1] & 0xe0) === 0xe0 && (bytes[1] & 6) !== 0);
  return ext === '.aac' && (at('ADIF') || (sync && (bytes[1] & 0xf6) === 0xf0));
}

async function inspectAudio(file) {
  const ext = path.extname(file).toLowerCase();
  if (!EXTENSIONS.has(ext)) throw new Error('M4A, MP3, AAC, AMR, WAV 파일을 선택하세요.');
  const st = await fs.stat(file);
  if (!st.isFile() || !st.size) throw new Error('비어 있거나 일반 파일이 아닙니다.');
  if (st.size > MAX_BYTES) throw Object.assign(new Error('파일 크기는 최대 300MB입니다.'), { statusCode: 413 });
  const handle = await fs.open(file, 'r');
  try {
    const { bytesRead, buffer } = await handle.read({ buffer: Buffer.alloc(16), position: 0 });
    if (!matchesAudioHeader(buffer.subarray(0, bytesRead), ext)) throw new Error('파일 내용이 선택한 오디오 형식과 일치하지 않습니다.');
    return st.size;
  } finally {
    await handle.close();
  }
}

module.exports = { EXTENSIONS, MAX_BYTES, inspectAudio };
