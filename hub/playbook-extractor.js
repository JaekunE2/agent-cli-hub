'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { sanitizeShareText, sanitizePayload } = require('./session-share');

const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,48}$/;
const FILE_PATH_RE = /(?:^|[\s`'"(])([A-Za-z0-9_.-]+(?:[/\\][A-Za-z0-9_.-]+)+\.[A-Za-z0-9]{1,8})\b/g;

function normalizeSlug(raw) {
  const s = String(raw || '').trim().toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 48);
  return s;
}

function draftPlaybookFromSession(rawPayload, { name = '', description = '' } = {}) {
  const clean = sanitizePayload(rawPayload || {}, { maskPaths: true });
  const title = sanitizeShareText(String(name || clean.title || 'session-playbook').slice(0, 80), { maskPaths: true });
  const desc = sanitizeShareText(String(description || `${title} 작업의 재사용 가능한 절차 플레이북`).slice(0, 240), { maskPaths: true });
  const slug = normalizeSlug(name || title) || 'session-playbook';

  const userSteps = clean.messages
    .filter((m) => m.role === 'user')
    .map((m) => String(m.text || '').replace(/\s+/g, ' ').trim().slice(0, 200))
    .filter(Boolean)
    .slice(0, 12);

  const fileSet = new Set();
  for (const m of clean.messages) {
    let hit;
    FILE_PATH_RE.lastIndex = 0;
    while ((hit = FILE_PATH_RE.exec(m.text || '')) !== null && fileSet.size < 16) {
      const candidate = hit[1];
      if (!candidate.includes('..') && !/^https?:/i.test(candidate)) fileSet.add(candidate.replace(/\\/g, '/'));
    }
  }

  const lastAsst = [...clean.messages].reverse().find((m) => m.role === 'assistant');
  const outcome = lastAsst ? String(lastAsst.text || '').replace(/\s+/g, ' ').trim().slice(0, 320) : '';

  const lines = [
    '---',
    `name: ${slug}`,
    `description: ${desc.replace(/[\r\n:]+/g, ' ')}`,
    '---',
    '',
    `# ${title}`,
    '',
    '## 언제 쓰나',
    `- ${desc}`,
    '',
    '## 절차',
    ...(userSteps.length ? userSteps.map((s, i) => `${i + 1}. ${s}`) : ['1. 작업 목표와 대상 범위를 확인합니다.']),
    '',
  ];
  if (fileSet.size) {
    lines.push('## 주요 참고 파일', ...[...fileSet].map((f) => `- \`${f}\``), '');
  }
  lines.push(
    '## 검증 기준',
    '- 수정한 파일의 구문 검사 및 관련 테스트 통과 확인',
    '- 기존 기능 회귀 및 민감 정보 노출 없음 확인',
    '',
    ...(outcome ? ['## 참고 메모 (최근 완료 요약)', `> ${outcome}`, ''] : []),
  );

  return {
    ok: true,
    slug,
    name: title,
    description: desc,
    content: lines.join('\n'),
    stepCount: userSteps.length,
    fileCount: fileSet.size,
  };
}

function savePlaybookSkill({ slug, content, vaultDir }) {
  const cleanSlug = String(slug || '').trim();
  if (!SLUG_RE.test(cleanSlug)) {
    throw new Error('스킬 slug는 영문 소문자·숫자·하이픈(2~49자)만 사용할 수 있습니다.');
  }
  const text = String(content || '');
  if (!text.trim() || Buffer.byteLength(text, 'utf8') > 256 * 1024) {
    throw new Error('플레이북 내용이 비어 있거나 256KB를 초과합니다.');
  }
  if (!vaultDir || !path.isAbsolute(vaultDir)) {
    throw new Error('유효한 vault 경로가 필요합니다.');
  }
  const skillsRoot = path.resolve(vaultDir, 'skills');
  const targetDir = path.resolve(skillsRoot, cleanSlug);
  if (!targetDir.startsWith(skillsRoot + path.sep)) {
    throw new Error('허용되지 않은 저장 경로입니다.');
  }
  const filePath = path.join(targetDir, 'SKILL.md');
  fs.mkdirSync(targetDir, { recursive: true });
  const tmp = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, filePath);
  return { ok: true, slug: cleanSlug, path: filePath };
}

module.exports = { draftPlaybookFromSession, savePlaybookSkill, normalizeSlug, SLUG_RE };
