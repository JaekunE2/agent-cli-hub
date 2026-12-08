'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');

const textExt = /\.(?:md|txt|csv|tsv|json)$/i;
const digest = (...parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const byteLimit = 24_000;
const inside = (root, file) => {
  const rel = path.relative(root, file);
  return Boolean(rel && !path.isAbsolute(rel) && rel.split(path.sep).every(part => !part.startsWith('.')));
};

async function dotsArtifacts(hub, term, body) {
  const { action, id, filename, content } = body;
  const sid = hub.termSessionId(term) || '';
  const termId = String(term.id);
  const outputDir = path.join(hub.baseDir, 'data', 'dot-outputs');
  if (action === 'create') {
    if (typeof filename !== 'string' || filename.length > 100 || !/^[\p{L}\p{N}][\p{L}\p{N} _.-]*$/u.test(filename)
      || !textExt.test(filename) || /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(filename)
      || typeof content !== 'string' || !content.trim() || Buffer.byteLength(content) > byteLimit) {
      return { status: 400, error: '파일명과 24 KB 이하의 텍스트 산출물이 필요합니다.' };
    }
    const dir = path.join(outputDir, digest(sid || termId, term.meta?.spawnedAt, filename, content));
    await fs.mkdir(dir, { recursive: true });
    const file = path.join(dir, filename);
    try { await fs.writeFile(file, content, { flag: 'wx' }); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
    if (!hub.artifacts.pinFile(sid, file, filename, termId)) throw new Error('Hub 산출물 등록 실패');
    return { filename };
  }
  if (action !== 'list' && action !== 'read') return { status: 400, error: '지원하는 작업은 list, read, create입니다.' };
  const roots = (await Promise.all([term.cwd, outputDir].filter(Boolean).map(root => fs.realpath(root).catch(() => null)))).filter(Boolean);
  const items = await hub.artifacts.list(sid, { termId });
  if (action === 'list') {
    const name = typeof body.name === 'string' ? body.name.toLowerCase() : '';
    return { items: items.filter(item => String(item.name).toLowerCase().includes(name)).slice(0, 30)
      .map(item => ({ id: digest(item.path), name: item.name, kind: item.kind, size: item.size })) };
  }
  const item = items.find(candidate => digest(candidate.path) === id);
  const file = item && await fs.realpath(item.path).catch(() => null);
  if (!file || !textExt.test(file) || !roots.some(root => inside(root, file))) {
    return { status: 404, error: '세션에서 읽을 수 있는 텍스트 산출물을 찾지 못했습니다.' };
  }
  const handle = await fs.open(file, 'r');
  try {
    if (!(await handle.stat()).isFile()) return { status: 404, error: '텍스트 산출물 파일이 없습니다.' };
    const bytes = Buffer.alloc(byteLimit + 1);
    const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0);
    return { filename: item.name, content: bytes.subarray(0, Math.min(bytesRead, byteLimit)).toString('utf8'), truncated: bytesRead > byteLimit };
  } finally {
    await handle.close();
  }
}

async function searchDotArtifacts(hub, terms, { groups, name }) {
  if (!Array.isArray(groups) || !groups.length || groups.length > 10 ||
      groups.some(g => typeof g !== 'string' || !g.trim()) || typeof name !== 'string' || !name.trim() || name.length > 160) {
    return { status: 400, error: '검색할 세션 그룹과 파일명 일부를 지정하세요.' };
  }
  const normalize = value => String(value).trim().toLowerCase();
  const groupData = hub.loadSessionGroups?.();
  const matches = (groupData?.groups || []).filter(g =>
    groups.some(query => [g.id, g.name].some(value => normalize(value) === normalize(query))));
  if (!matches.length) return { status: 404, error: '지정한 세션 그룹이 없습니다.' };
  const byId = new Map(matches.map(g => [g.id, g.name || g.id]));
  const items = [];
  for (const term of terms) {
    const gid = groupData.assignments?.[`term:${term.id}`] || groupData.assignments?.[`sid:${hub.termSessionId(term)}`];
    if (!byId.has(gid)) continue;
    const result = await dotsArtifacts(hub, term, { action: 'list', name: name.trim() });
    for (const item of result.items) {
      items.push({ ...item, termId: String(term.id), target: `t:${term.id}`, group: byId.get(gid) });
      if (items.length === 30) return { items, limitReached: true };
    }
  }
  return { items };
}

module.exports = { dotsArtifacts, searchDotArtifacts };
