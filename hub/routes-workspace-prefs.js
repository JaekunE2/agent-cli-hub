'use strict';

const fs = require('node:fs');
const path = require('node:path');

const RULE_FILES = ['AGENTS.md', 'CLAUDE.md', 'GEMINI.md', '.cursorrules'];

function isAllowedRuleRel(rel) {
  const norm = String(rel || '').replace(/\\/g, '/').replace(/^\/+/, '');
  if (!norm || norm.includes('..')) return false;
  if (RULE_FILES.includes(norm)) return true;
  return /^\.cursor\/rules\/[A-Za-z0-9._-]+\.(?:md|mdc)$/i.test(norm);
}

const UI_THEMES = ['system', 'light', 'dark', 'black', 'matrix'];
const UI_STYLES = ['default', 'sakuga'];
function createWorkspacePrefs({ hub, baseDir, parentSession, validSessionId, overviewStale, onError }) {
  const logErr = (scope, err) => {
    if (err?.code === 'ENOENT') return;
    if (typeof onError === 'function') onError(scope, err);
  };

  const termSeenFile = baseDir ? path.join(baseDir, 'data', 'term-seen.json') : '';
  let termSeenCache = null;
  function loadTermSeen() {
    if (termSeenCache) return termSeenCache;
    const map = new Map();
    if (termSeenFile) {
      try {
        const raw = JSON.parse(fs.readFileSync(termSeenFile, 'utf8'));
        if (raw && typeof raw === 'object') {
          for (const [k, v] of Object.entries(raw)) {
            if (typeof v === 'number' && Number.isFinite(v) && v > 0) map.set(k, v);
          }
        }
      } catch (err) { logErr('term-seen:read', err); }
    }
    termSeenCache = map;
    return map;
  }
  function saveTermSeen(map) {
    try {
      // Keep recent decisions first, even when the completion itself is old.
      const updated=[], retained=[];
      for (const entry of map) {
        const [key,value]=entry;
        (termSeenCache?.get(key)===value ? retained : updated).push(entry);
      }
      const entries=updated.concat(retained).slice(0,Math.max(400,3*(hub.terms?.size || 0)));
      if (termSeenFile) {
        fs.mkdirSync(path.dirname(termSeenFile), { recursive: true });
        const tmp = `${termSeenFile}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(entries)), 'utf8');
        fs.renameSync(tmp, termSeenFile);
      }
      termSeenCache = new Map(entries);
      return true;
    } catch (err) {
      logErr('term-seen:write', err);
      return false;
    }
  }

  function commitRead(map, event, res, send) {
    if (map && !saveTermSeen(map)) {
      send(res,500,{error:'읽음 상태를 저장하지 못했습니다.'});
      return true;
    }
    if (map) {
      overviewStale();
      hub.publishEvent?.('term-seen',event);
    }
    send(res,200,{ok:true,...event,seenAt:event.at});
    return true;
  }

  const uiPrefsFile = baseDir ? path.join(baseDir, 'data', 'ui-prefs.json') : '';
  let uiPrefsCache = null;
  function loadUiPrefs() {
    if (uiPrefsCache) return uiPrefsCache;
    let obj = {};
    if (uiPrefsFile) {
      try {
        const raw = JSON.parse(fs.readFileSync(uiPrefsFile, 'utf8'));
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) obj = raw;
      } catch (err) { logErr('ui-prefs:read', err); }
    }
    if (obj.style === 'ascii') {
      obj.theme = 'matrix';
      obj.style = 'default';
    }
    uiPrefsCache = obj;
    return obj;
  }
  function saveUiPrefs(patch) {
    const previous = loadUiPrefs();
    const cur = { ...previous };
    if (patch && typeof patch === 'object') {
      if (patch.sideStaleDays !== undefined) {
        const n = Number(patch.sideStaleDays);
        if (Number.isFinite(n) && n >= 0 && n <= 365) cur.sideStaleDays = Math.floor(n);
      }
      if (patch.dormantHours !== undefined) {
        const n = Number(patch.dormantHours);
        if (Number.isFinite(n) && n >= 1 && n <= 24) cur.dormantHours = Math.floor(n);
      }
      if (patch.dailyTokenBudget !== undefined) {
        const n = Number(patch.dailyTokenBudget);
        if (Number.isFinite(n) && n >= 0 && n <= 1_000_000_000) cur.dailyTokenBudget = Math.floor(n);
      }
      if (patch.sideStaleGroupDays && typeof patch.sideStaleGroupDays === 'object' && !Array.isArray(patch.sideStaleGroupDays)) {
        const clean = {};
        for (const [k, v] of Object.entries(patch.sideStaleGroupDays)) {
          if (typeof k !== 'string' || !k || k.length > 100) continue;
          const n = Number(v);
          if (Number.isFinite(n) && n >= 0 && n <= 365) clean[k] = Math.floor(n);
        }
        cur.sideStaleGroupDays = clean;
      }
      if (typeof patch.theme === 'string' && UI_THEMES.includes(patch.theme)) {
        cur.theme = patch.theme;
      }
      if (['auto', 'soft', 'still', 'off'].includes(patch.matrixRain)) cur.matrixRain = patch.matrixRain;
      if (patch.style === 'ascii') cur.theme = 'matrix';
      if (UI_STYLES.includes(patch.style)) {
        cur.style = patch.style;
      }
      if (['plain', 'ink', 'full'].includes(patch.navEffect)) cur.navEffect = patch.navEffect;
      if (typeof patch.vfx === 'string' && ['vivid', 'subtle', 'off'].includes(patch.vfx)) {
        cur.vfx = patch.vfx;
      }
      if (typeof patch.motion === 'string' && ['standard', 'soft', 'off'].includes(patch.motion)) {
        cur.motion = patch.motion;
      }
      if (typeof patch.alertCue === 'string' && ['important', 'off'].includes(patch.alertCue)) {
        cur.alertCue = patch.alertCue;
      }
      if (typeof patch.topRightApp === 'string' && /^[a-z0-9._-]{1,64}$/i.test(patch.topRightApp)) {
        cur.topRightApp = patch.topRightApp;
      }
    }
    if (JSON.stringify(cur) === JSON.stringify(previous)) return previous;
    cur.updatedAt = Math.max(Date.now(), (Number(previous.updatedAt) || 0) + 1);
    if (uiPrefsFile) {
      const tmp = `${uiPrefsFile}.${process.pid}.tmp`;
      try {
        fs.mkdirSync(path.dirname(uiPrefsFile), { recursive: true });
        fs.writeFileSync(tmp, JSON.stringify(cur, null, 2), 'utf8');
        fs.renameSync(tmp, uiPrefsFile);
      } catch (err) {
        try { fs.unlinkSync(tmp); } catch {}
        logErr('ui-prefs:write', err);
        throw err;
      }
    }
    uiPrefsCache = cur;
    return cur;
  }

  async function handle(p, url, req, res, body, send) {
    if (p === '/api/ui-prefs' && req.method === 'GET') {
      send(res, 200, { ok: true, prefs: loadUiPrefs(), themes: UI_THEMES, styles: UI_STYLES });
      return true;
    }
    if (p === '/api/ui-prefs' && req.method === 'POST') {
      const b = await body(req);
      const previous = loadUiPrefs();
      let prefs;
      try { prefs = saveUiPrefs(b); }
      catch {
        send(res, 503, { ok:false, error:'설정을 저장하지 못했습니다.' });
        return true;
      }
      if (prefs !== previous) {
        try { hub?.publishEvent?.('ui-prefs', { prefs }); } catch {}
      }
      send(res, 200, { ok: true, prefs });
      return true;
    }

    if (p === '/api/workspace/rules' && (req.method === 'GET' || req.method === 'POST')) {
      const reqBody = req.method === 'POST' ? await body(req) : null;
      const rawCwd = req.method === 'POST' ? String(reqBody?.cwd || '') : String(url.searchParams.get('cwd') || '');
      const cwd = rawCwd && path.isAbsolute(rawCwd) && fs.existsSync(rawCwd) ? path.resolve(rawCwd) : '';
      if (!cwd) { send(res, 400, { error: '유효한 작업 폴더(cwd)가 필요합니다.' }); return true; }
      if (req.method === 'GET') {
        const found = [];
        for (const rel of RULE_FILES) {
          const full = path.resolve(cwd, rel);
          if (!full.startsWith(cwd + path.sep)) continue;
          try {
            const st = fs.statSync(full);
            if (!st.isFile() || st.size > 512 * 1024) continue;
            found.push({ path: rel, exists: true, size: st.size, mtimeMs: Math.trunc(st.mtimeMs), content: fs.readFileSync(full, 'utf8') });
          } catch (err) { logErr('workspace-rules:read', err); }
        }
        const rulesDir = path.join(cwd, '.cursor', 'rules');
        try {
          for (const name of fs.readdirSync(rulesDir)) {
            const rel = `.cursor/rules/${name}`;
            if (!isAllowedRuleRel(rel)) continue;
            const full = path.resolve(cwd, rel);
            try {
              const st = fs.statSync(full);
              if (!st.isFile() || st.size > 512 * 1024) continue;
              found.push({ path: rel, exists: true, size: st.size, mtimeMs: Math.trunc(st.mtimeMs), content: fs.readFileSync(full, 'utf8') });
            } catch (err) { logErr('workspace-rules:read', err); }
          }
        } catch (err) { logErr('workspace-rules:readdir', err); }
        send(res, 200, { ok: true, cwd, files: found, available: RULE_FILES });
        return true;
      }
      const rel = String(reqBody?.path || '').replace(/\\/g, '/');
      if (!isAllowedRuleRel(rel)) { send(res, 400, { error: '허용되지 않은 규칙 파일 경로입니다.' }); return true; }
      const content = typeof reqBody?.content === 'string' ? reqBody.content : null;
      if (content === null || Buffer.byteLength(content, 'utf8') > 512 * 1024) {
        send(res, 400, { error: '내용이 올바르지 않거나 512KB를 초과합니다.' });
        return true;
      }
      const full = path.resolve(cwd, rel);
      if (!full.startsWith(cwd + path.sep)) { send(res, 403, { error: '작업 폴더 밖에는 저장할 수 없습니다.' }); return true; }
      fs.mkdirSync(path.dirname(full), { recursive: true });
      const tmp = `${full}.${process.pid}.tmp`;
      fs.writeFileSync(tmp, content, 'utf8');
      fs.renameSync(tmp, full);
      send(res, 200, { ok: true, cwd, path: rel, size: Buffer.byteLength(content, 'utf8') });
      return true;
    }

    if (p === '/api/term/unread' && req.method === 'POST') {
      const b=await body(req);
      const id=String(b?.id||'');
      const term=hub.terms.get(id);
      const item=term?.exited===null && hub.termInfo(term);
      const sessionId=item && (item.sessionId || parentSession(hub,term) || '');
      const done=Number(item?.turnEndedAt||item?.lastOutputAt);
      if(!item || !['claude','codex','agy'].includes(item.agent) || item.startedAt!==b.startedAt ||
        sessionId!==(b.sessionId||'') || item.status!=='idle' || item.needsInput ||
        item.startupBlock || item.turnAborted || item.turnStoppedAt || !(item.lastInputAt>0) ||
        done!==b.doneAt || done<=item.lastInputAt || done<=item.startedAt){
        send(res,409,{error:'완료 상태가 바뀌었습니다. 세션을 다시 확인하세요.'});
        return true;
      }
      const map=new Map(loadTermSeen());
      map.set('unread:'+(sessionId?'sid:'+sessionId:'term:'+id),done);
      return commitRead(map,{id,sessionId,manual:done,startedAt:item.startedAt},res,send);
    }
    if (p === '/api/term/seen' && req.method === 'POST') {
      const b = await body(req);
      const map = new Map(loadTermSeen());
      const now = Date.now();
      const at = Math.min(now, Number(b?.at) || now);
      let changed = false;
      function mark(key, stamp) {
        const manual = 'unread:' + key;
        if (map.get(manual) <= stamp && map.delete(manual)) changed = true;
        if (stamp > (map.get(key) || 0)) { map.set(key,stamp); changed = true; }
      }
      function record({id,sessionId,at}) {
        if (id) mark('term:'+id,at);
        if (sessionId && validSessionId(sessionId)) mark('sid:'+sessionId,at);
      }
      function reject(status, error) {
        send(res,status,{error});
        return true;
      }
      if (b?.all === true && b.items === undefined) {
        for (const t of hub.terms.values()) {
          if (t.exited === null) record({id:t.id,sessionId:parentSession(hub,t),at});
        }
        return commitRead(changed && map,{all:true,at},res,send);
      }
      const batch=b?.items !== undefined;
      const rows=batch ? b.items : [b];
      if (!Array.isArray(rows) || !rows.length || (batch && rows.length>hub.terms.size)) {
        return reject(400,'확인할 세션 목록이 올바르지 않습니다.');
      }
      const items=[];
      const ids=new Set();
      for (const row of rows) {
        const id=String(row?.id ?? '').trim();
        const sessionId=typeof row?.sessionId==='string' ? row.sessionId.trim() : '';
        if ((id && !/^\d+$/.test(id)) || (!id && (batch || !sessionId)) || ids.has(id) ||
            (batch && (!Number.isFinite(row.startedAt) || !Number.isFinite(row.doneAt)))) {
          return reject(400,'확인할 세션 정보가 올바르지 않습니다.');
        }
        ids.add(id);
        const item={id,sessionId,at};
        if (row.startedAt!=null || row.doneAt!=null) {
          const t=hub.terms.get(id);
          const info=t && hub.termInfo(t);
          const done=Number(info?.turnEndedAt||info?.lastOutputAt||0);
          if (!info || info.startedAt!==row.startedAt || (info.sessionId || parentSession(hub,t) || '')!==sessionId ||
              (row.doneAt!=null && row.doneAt!==done)) {
            return reject(409,'완료 상태가 바뀌었습니다. 세션을 다시 확인하세요.');
          }
          item.startedAt=info.startedAt;
          if (row.doneAt!=null) item.at=item.doneAt=done;
        }
        record(item);
        items.push(item);
      }
      return commitRead(changed && map,batch ? {items} : items[0],res,send);
    }

    return false;
  }

  return { loadTermSeen, saveTermSeen, loadUiPrefs, saveUiPrefs, handle };
}

module.exports = { createWorkspacePrefs, RULE_FILES, isAllowedRuleRel };
