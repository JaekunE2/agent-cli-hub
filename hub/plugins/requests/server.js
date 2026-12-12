'use strict';
// Requests plugin: a text-only inbox for bugs, connection problems and feature requests, kept by the hub so an
// agent can pick them up later. Nothing but text is stored (no files, no screenshots): a request is a title, a body,
// a type and a short history of notes.
//
//   config requests: { cwd: "folder a dispatched agent starts in", agent: "claude" | "codex", maxText: 20000,
//                      github: "owner/repo" | { repo, label?, authors?, every? } }   (see github.js)
//   (all optional; the plugin works without any config)
//
// With requests.github set, the main hub also takes issues from that repository (teammates write them there) and
// reports status changes back to the issue.
//
// Life of a request: open → doing (claimed by a session, or dispatched to one) → done | blocked | dropped.
// "dispatch" opens a Claude/Codex terminal (or uses --to t:N) and types a prompt that tells the agent to report back
// with `ccd requests note|done|block <id>`. Main hub only for dispatch; side instances can read and add.
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const githubSync = require('./github');

const TYPES = ['bug', 'connection', 'feature', 'other'];
const STATUSES = ['open', 'doing', 'done', 'blocked', 'dropped'];
const TYPE_LABEL = { bug: '버그', connection: '연결', feature: '기능 요청', other: '기타' };

module.exports = function requestsPlugin(api) {
  const C = api.config.requests === false ? null : (api.config.requests || {});
  if (!C) return { enabled: false };
  const FILE = path.join(api.dataDir, 'requests.json');
  const MAX = Number(C.maxText) || 20000;
  const main = !api.instance || api.instance.main;
  fs.mkdirSync(api.dataDir, { recursive: true });

  const load = () => { try { const j = JSON.parse(fs.readFileSync(FILE, 'utf8')); return { seq: j.seq || 0, items: Array.isArray(j.items) ? j.items : [] }; } catch { return { seq: 0, items: [] }; } };
  let db = load();
  let mtime = 0;
  const fresh = () => { // another hub instance (or a hand edit) may have written the file
    try { const m = fs.statSync(FILE).mtimeMs; if (m !== mtime) { db = load(); mtime = m; } } catch {}
    return db;
  };
  const save = () => {
    const tmp = `${FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(db, null, 1));
    fs.renameSync(tmp, FILE);
    try { mtime = fs.statSync(FILE).mtimeMs; } catch {}
    try { api.hub.publishEvent?.('requests', { open: db.items.filter((x) => x.status === 'open').length }); } catch {}
  };
  // text only: drop control characters (keep newlines/tabs), cap the length
  const clean = (s, n = MAX) => String(s ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, n);
  const find = (id) => fresh().items.find((x) => x.id.toLowerCase() === String(id || '').trim().toLowerCase().replace(/^(?!r)/, 'r'));
  const note = (it, by, text, status) => {
    it.notes = it.notes || [];
    it.notes.push({ at: new Date().toISOString(), by: clean(by, 80) || 'hub', ...(status ? { status } : {}), ...(text ? { text: clean(text, 4000) } : {}) });
    it.notes = it.notes.slice(-60);
    it.updatedAt = new Date().toISOString();
  };

  function add(b) {
    const text = clean(b.text);
    if (!text) throw Object.assign(new Error('text required'), { code: 400 });
    fresh();
    const type = TYPES.includes(b.type) ? b.type : 'other';
    const title = clean(b.title, 140) || text.split('\n')[0].slice(0, 80);
    const now = new Date().toISOString();
    const it = { id: `R${++db.seq}`, type, title, text, status: 'open', source: clean(b.source, 80) || 'hub', createdAt: now, updatedAt: now, notes: [],
      ...(b.gh ? { gh: b.gh } : {}) };
    db.items.push(it);
    save();
    return it;
  }
  function update(b) {
    const it = find(b.id);
    if (!it) throw Object.assign(new Error(`no request ${b.id}`), { code: 404 });
    const status = b.status && STATUSES.includes(b.status) ? b.status : null;
    if (b.status && !status) throw Object.assign(new Error(`status must be one of ${STATUSES.join(', ')}`), { code: 400 });
    if (!status && !clean(b.note)) throw Object.assign(new Error('nothing to change'), { code: 400 });
    if (status) it.status = status;
    if (b.by && status === 'doing') it.owner = clean(b.by, 80);
    if (b.title) it.title = clean(b.title, 140);
    note(it, b.by, b.note, status);
    save();
    if (status && it.gh && sync) sync.report(it, status, clean(b.note, 4000));   // back to the GitHub issue, in the background
    return it;
  }
  // status/note changes that came from GitHub itself (not reported back)
  function mark(it, status, text, by = 'github') {
    if (status) it.status = status;
    note(it, by, text, status);
    save();
  }
  const sync = main && C.github ? githubSync({ conf: C.github, api, fetcher: api.fetch, store: { db: fresh, add, mark, find, save } }) : null;

  // the text an agent gets: the request plus how to report back
  function prompt(it, ccd = 'ccd') {
    return [
      `[관제 요청 ${it.id} · ${TYPE_LABEL[it.type] || it.type}] ${it.title}`,
      '',
      it.text,
      ...(it.gh ? ['', `GitHub 이슈: ${it.gh.url} (상태를 바꾸면 관제가 이 이슈에 댓글로 알리고, 완료·취소 시 이슈를 닫습니다)`] : []),
      ...(it.notes || []).filter((n) => n.text).slice(-5).map((n) => `- 메모(${new Date(n.at).toLocaleString('sv-SE').slice(0, 16)} ${n.by}): ${n.text}`),
      '',
      it.type === 'feature' ? '이 기능 요청을 구현하고, 실제로 동작하는지 확인해 주세요.' : '이 문제의 원인을 찾아 고치고, 고친 뒤 실제로 동작하는지 확인해 주세요.',
      `진행 메모: ${ccd} requests note ${it.id} "내용"`,
      `끝나면: ${ccd} requests done ${it.id} "무엇을 바꿨고 어떻게 확인했는지 한두 줄"`,
      `사용자 결정이 필요하거나 막히면: ${ccd} requests block ${it.id} "이유"`,
    ].join('\n');
  }

  function ccd(args, timeout = 120e3) {
    return new Promise((ok) => {
      const c = spawn(process.execPath, [path.join(api.baseDir, 'ccd.js'), ...args], { cwd: api.baseDir, windowsHide: true, env: { ...process.env, ACH_HUB_PARENT_TERM: '' } });
      let out = '';
      const t = setTimeout(() => { try { c.kill(); } catch {} }, timeout);
      c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; });
      c.on('error', (e) => { clearTimeout(t); ok({ code: -1, out: e.message }); });
      c.on('exit', (code) => { clearTimeout(t); ok({ code, out: out.trim() }); });
    });
  }
  async function dispatch(b) {
    const it = find(b.id);
    if (!it) throw Object.assign(new Error(`no request ${b.id}`), { code: 404 });
    if (['done', 'dropped'].includes(it.status)) throw Object.assign(new Error(`${it.id} is ${it.status}; reopen it first`), { code: 409 });
    let target = clean(b.to, 20);
    const agent = ['claude', 'codex'].includes(b.agent) ? b.agent : (C.agent || 'claude');
    if (target && !/^t:\d+$/.test(target)) throw Object.assign(new Error('to must look like t:12'), { code: 400 });
    if (!target) {
      const cwd = clean(b.cwd, 400) || C.cwd || path.dirname(api.baseDir);
      const n = await ccd(['new', agent, '--cwd', cwd, '--title', `${it.id} ${it.title}`.slice(0, 60)]);
      const m = /^t:(\d+)/m.exec(n.out);
      if (!m) throw Object.assign(new Error(`could not open a terminal: ${n.out.split('\n').pop()}`), { code: 500 });
      target = `t:${m[1]}`;
      if (/READY-BLOCKED/.test(n.out)) {
        note(it, 'hub', `${target} 을 열었지만 확인 창이 떠 있어 프롬프트를 보내지 않았습니다`);
        save();
        return { it, target, sent: false, out: n.out };
      }
    }
    // record the hand-over first: a quick agent may report back before send returns
    const before = { status: it.status, owner: it.owner };
    const text = prompt(it);
    it.status = 'doing'; it.owner = target;
    note(it, 'hub', `${target} 에 맡김 (${agent})`, 'doing');
    save();
    const s = await ccd(['send', target, text]);
    if (s.code !== 0) {
      const cur = find(it.id);
      if (cur) { Object.assign(cur, before); note(cur, 'hub', `${target} 에 보내지 못함`, before.status); save(); }
      throw Object.assign(new Error(`send to ${target} failed: ${s.out.split('\n').pop()}`), { code: 500 });
    }
    return { it: find(it.id) || it, target, sent: true };
  }

  const R = api.routeBase;
  return {
    enabled: true,
    start() { sync?.start(); },
    stop() { sync?.stop(); },
    overview: () => ({ requestsInbox: { open: fresh().items.filter((x) => x.status === 'open').length, doing: db.items.filter((x) => x.status === 'doing').length } }),
    async handleApi(p, url, req, res, body, send) {
      if (!p.startsWith(R)) return false;
      const fail = (e) => { send(res, e.code || 500, { error: e.message }); return true; };
      try {
        if (p === R && req.method === 'GET') {
          const want = (url.searchParams.get('status') || '').split(',').filter(Boolean);
          const items = fresh().items.filter((x) => !want.length || want.includes(x.status)).slice().reverse();
          send(res, 200, { items, maxText: MAX, types: TYPES, statuses: STATUSES, main, github: sync ? sync.info() : null });
          return true;
        }
        const m = /^\/(show|prompt)\/(R\d+)$/i.exec(p.slice(R.length));
        if (m && req.method === 'GET') {
          const it = find(m[2]);
          if (!it) return fail(Object.assign(new Error(`no request ${m[2]}`), { code: 404 }));
          send(res, 200, m[1] === 'prompt' ? { id: it.id, prompt: prompt(it) } : { item: it });
          return true;
        }
        if (req.method !== 'POST') return false;
        const b = await body(req);
        if (p === `${R}/add`) { send(res, 200, { ok: true, item: add(b) }); return true; }
        if (p === `${R}/update`) { send(res, 200, { ok: true, item: update(b) }); return true; }
        if (p === `${R}/sync`) {
          if (!sync) return fail(Object.assign(new Error(main ? 'requests.github is not configured' : 'side hub instance: GitHub sync runs on the main hub'), { code: 400 }));
          send(res, 200, { ok: true, ...(await sync.poll()), github: sync.info() });
          return true;
        }
        if (p === `${R}/dispatch`) {
          if (!main) return fail(Object.assign(new Error('side hub instance: dispatch only on the main hub'), { code: 403 }));
          const r = await dispatch(b);
          send(res, 200, { ok: true, item: r.it, target: r.target, sent: r.sent });
          return true;
        }
      } catch (e) { return fail(e); }
      return false;
    },
  };
};
module.exports.TYPES = TYPES;
module.exports.STATUSES = STATUSES;
