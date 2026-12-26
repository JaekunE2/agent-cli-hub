'use strict';

const fs = require('node:fs');
const path = require('node:path');

const BACKUP_SCHEMA = 'agent-cli-hub-backup-v1';
const MAX_BACKUP_BYTES = 4 * 1024 * 1024;
const MAX_SKILLS = 50;
const MAX_SKILL_BYTES = 256 * 1024;
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,48}$/;

function readJsonSafe(file, fallback = null) {
  if (!file) return fallback;
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch { return fallback; }
}

function writeJsonAtomic(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

// Exports ONLY non-secret portable Hub settings (never .token, webhooks, relay secrets, OAuth creds, or transcripts).
function exportHubSettings({ baseDir, vaultDir } = {}) {
  const uiPrefs = readJsonSafe(baseDir ? path.join(baseDir, 'data', 'ui-prefs.json') : '', {}) || {};
  const sessionGroups = readJsonSafe(baseDir ? path.join(baseDir, 'session-groups.json') : '', { groups: [], assignments: {} }) || { groups: [], assignments: {} };

  if (baseDir && Array.isArray(sessionGroups.groups))
    sessionGroups.groups=sessionGroups.groups.map(g=>g?.wikiRef?require('./wiki-storage').expand(baseDir,g):g);

  const snippetCandidates = [
    vaultDir ? path.join(vaultDir, 'slash-snippets.json') : '',
    baseDir ? path.join(baseDir, 'data', 'slash-snippets.json') : '',
  ].filter(Boolean);
  let slashSnippets = [];
  for (const f of snippetCandidates) {
    const parsed = readJsonSafe(f, null);
    if (Array.isArray(parsed)) { slashSnippets = parsed; break; }
    if (Array.isArray(parsed?.snippets)) { slashSnippets = parsed.snippets; break; }
  }

  const playbooks = [];
  if (vaultDir) {
    const skillsDir = path.join(vaultDir, 'skills');
    try {
      const ents = fs.readdirSync(skillsDir, { withFileTypes: true });
      for (const ent of ents) {
        if (playbooks.length >= MAX_SKILLS) break;
        if (!ent.isDirectory() || !SLUG_RE.test(ent.name)) continue;
        const skillFile = path.join(skillsDir, ent.name, 'SKILL.md');
        try {
          const st = fs.statSync(skillFile);
          if (!st.isFile() || st.size > MAX_SKILL_BYTES) continue;
          playbooks.push({ slug: ent.name, content: fs.readFileSync(skillFile, 'utf8') });
        } catch {}
      }
    } catch {}
  }

  return {
    ok: true,
    schema: BACKUP_SCHEMA,
    exportedAt: Date.now(),
    excludedSecrets: true,
    data: {
      uiPrefs,
      sessionGroups,
      slashSnippets,
      playbooks,
    },
  };
}

function importHubSettings(bundle, { baseDir, vaultDir, dryRun = false } = {}) {
  if (!bundle || typeof bundle !== 'object' || bundle.schema !== BACKUP_SCHEMA) {
    throw new Error('지원하지 않는 백업 파일 형식입니다 (agent-cli-hub-backup-v1 필요).');
  }
  const size = Buffer.byteLength(JSON.stringify(bundle), 'utf8');
  if (size > MAX_BACKUP_BYTES) {
    throw new Error('백업 파일이 너무 큽니다 (최대 4MB).');
  }
  const d = bundle.data && typeof bundle.data === 'object' ? bundle.data : {};

  const uiPrefs = d.uiPrefs && typeof d.uiPrefs === 'object' && !Array.isArray(d.uiPrefs) ? d.uiPrefs : null;
  const sessionGroups = d.sessionGroups && typeof d.sessionGroups === 'object' && !Array.isArray(d.sessionGroups) ? d.sessionGroups : null;
  const slashSnippets = Array.isArray(d.slashSnippets) ? d.slashSnippets.filter((s) => s && typeof s.name === 'string' && typeof s.prompt === 'string') : [];
  const rawPlaybooks = Array.isArray(d.playbooks) ? d.playbooks : [];
  const playbooks = [];
  for (const pb of rawPlaybooks.slice(0, MAX_SKILLS)) {
    const slug = String(pb?.slug || '').trim();
    if (!SLUG_RE.test(slug)) throw new Error(`유효하지 않은 플레이북 slug입니다: ${slug}`);
    const content = String(pb?.content || '');
    if (Buffer.byteLength(content, 'utf8') > MAX_SKILL_BYTES) throw new Error(`플레이북 크기가 256KB를 초과합니다: ${slug}`);
    playbooks.push({ slug, content });
  }

  const summary = {
    uiPrefsKeys: uiPrefs ? Object.keys(uiPrefs).length : 0,
    groupsCount: Array.isArray(sessionGroups?.groups) ? sessionGroups.groups.length : 0,
    snippetsCount: slashSnippets.length,
    playbooksCount: playbooks.length,
  };

  if (dryRun) return { ok: true, dryRun: true, summary };

  if (baseDir && uiPrefs) {
    const target = path.join(baseDir, 'data', 'ui-prefs.json');
    const cur = readJsonSafe(target, {}) || {};
    writeJsonAtomic(target, { ...cur, ...uiPrefs });
  }
  if (baseDir && sessionGroups) {
    const target = path.join(baseDir, 'session-groups.json');
    const cur = readJsonSafe(target, { groups: [], assignments: {} }) || { groups: [], assignments: {} };
    const existingIds = new Set((cur.groups || []).map((g) => g.id));
    const mergedGroups = [...(cur.groups || [])];
    for (const g of (Array.isArray(sessionGroups.groups) ? sessionGroups.groups : [])) {
      if (g?.id && !existingIds.has(g.id)) {
        const {wikiRef,...portable}=g;
        mergedGroups.push(portable);
        existingIds.add(g.id);
      }
    }
    const mergedAssignments = { ...(sessionGroups.assignments || {}), ...(cur.assignments || {}) };
    writeJsonAtomic(target, { ...cur, groups: mergedGroups, assignments: mergedAssignments });
  }
  if (slashSnippets.length) {
    const target = vaultDir ? path.join(vaultDir, 'slash-snippets.json') : (baseDir ? path.join(baseDir, 'data', 'slash-snippets.json') : '');
    if (target) {
      const curRaw = readJsonSafe(target, []);
      const curList = Array.isArray(curRaw) ? curRaw : (Array.isArray(curRaw?.snippets) ? curRaw.snippets : []);
      const byName = new Map(curList.filter((s) => s?.name).map((s) => [s.name, s]));
      for (const s of slashSnippets) byName.set(s.name, s);
      writeJsonAtomic(target, [...byName.values()]);
    }
  }
  if (vaultDir && playbooks.length) {
    const skillsRoot = path.resolve(vaultDir, 'skills');
    for (const pb of playbooks) {
      const targetDir = path.resolve(skillsRoot, pb.slug);
      if (!targetDir.startsWith(skillsRoot + path.sep)) throw new Error('허용되지 않은 스킬 경로입니다.');
      fs.mkdirSync(targetDir, { recursive: true });
      const file = path.join(targetDir, 'SKILL.md');
      const tmp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, pb.content, 'utf8');
      fs.renameSync(tmp, file);
    }
  }

  return { ok: true, dryRun: false, summary };
}

module.exports = { exportHubSettings, importHubSettings, BACKUP_SCHEMA };
