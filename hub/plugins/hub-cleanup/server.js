'use strict';
// Hub cleanup plugin: periodic scan for duplicates / old versions / caches / old files, a 2-stage per-drive trash
// (<drive>:\.hub-trash\stage1 → stage2 → purge) and approvals before anything irreversible.
//
//   config hubCleanup: { rules, protect, protect_ext: [".hwp", ".pdf", …], hard_protect, min_age_days, stage1_days,
//                        stage2_days, artifact_stores, cluster_bytes, python: "python", schedule: { weekday: 0-6, at: "03:00" } }
//   (rule format: see cleanup.py). Pinned outputs of this hub (artifacts-store.json) are always protected.
//   protect_ext: a file with one of these extensions is never moved; a folder holding one is never moved as a whole.
//   The 정리 view can change the periods, the extensions and each rule's days (written back to config.json), and the
//   config is read again before every run, so a change applies from the next scan without a restart.
//
// A run = scan → "safe" items to stage1 → "confirm" items wait for an approval → stage1 older than stage1_days →
// stage2 → stage2 past stage2_days waits for a purge approval. Before each batch is moved and before a purge is asked,
// the worker writes a content report (kinds of data, extensions, original folders, largest files, full list); the
// approval names it and says in one line what is inside. Approvals are files in approvals/ (the telegram plugin turns
// them into buttons) and can also be given in the hub view. Main hub only; side instances only read.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');

module.exports = function hubCleanupPlugin(api) {
  const CONFIG_FILE = path.join(api.baseDir, 'config.json');
  const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
  const fromFile = () => { const c = readJson(CONFIG_FILE, null)?.hubCleanup; return c && Array.isArray(c.rules) ? c : null; };
  let C = fromFile() || api.config.hubCleanup || null;
  if (!C || !Array.isArray(C.rules)) return { enabled: false };
  const DATA = api.dataDir;
  const REPORTS = path.join(DATA, 'reports');
  const CFG = path.join(DATA, 'cleanup-config.json');
  const STATE = path.join(DATA, 'state.json');
  const APPROVALS = path.join(api.baseDir, 'approvals');
  const main = !api.instance || api.instance.main;
  fs.mkdirSync(DATA, { recursive: true });
  function refresh() {
    C = fromFile() || C;
    const workerCfg = { ...C, artifact_stores: C.artifact_stores || [path.join(api.baseDir, 'artifacts-store.json')] };
    delete workerCfg.schedule; delete workerCfg.python;
    try { fs.writeFileSync(CFG, JSON.stringify(workerCfg, null, 1)); } catch {}
  }
  refresh();
  const state = readJson(STATE, { last: null, pending: [], history: [] });
  const save = () => { try { fs.writeFileSync(STATE, JSON.stringify(state, null, 1)); } catch {} };
  const note = (msg) => { state.history.unshift({ at: Date.now(), msg }); state.history = state.history.slice(0, 50); save(); api.log(msg); };
  const gb = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(2)} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.round((b || 0) / 1e3)} KB`);
  const rep = (f) => (f ? path.basename(f) : null);

  function worker(...args) {
    return new Promise((ok) => {
      const c = spawn(C.python || 'python', ['-X', 'utf8', path.join(api.dir, 'cleanup.py'), ...args, '--config', CFG], { windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
      let out = '', err = '';
      c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { err = (err + d).slice(-4000); });
      c.on('error', (e) => ok({ error: e.message }));
      c.on('exit', (code) => { try { ok(code === 0 ? JSON.parse(out.trim().split('\n').pop()) : { error: (err || out).trim().split('\n').pop() || `exit ${code}` }); } catch { ok({ error: 'bad worker output' }); } });
    });
  }
  // detail = what kind of data is in the batch (one line) + where the full content report is
  function ask(kind, title, detail, payload) {
    const id = `${kind}-${crypto.randomBytes(4).toString('hex')}`;
    fs.mkdirSync(APPROVALS, { recursive: true });
    fs.writeFileSync(path.join(APPROVALS, `${id}.json`), JSON.stringify({ type: kind, title, detail, requester: 'hub-cleanup', status: 'pending', ttlMs: 3 * 864e5, createdAt: new Date().toISOString(), ...(payload.reportMd ? { report: payload.reportMd } : {}) }, null, 1));
    state.pending.push({ id, kind, title, payload, at: Date.now() });
    save();
  }
  let busy = null, statusCache = { at: 0, v: null };
  function runAll() {
    if (busy) return busy;
    busy = (async () => {
      refresh();
      const s = await worker('scan', '--reports', REPORTS);
      if (s.error) return note(`scan failed: ${s.error}`);
      state.last = { at: Date.now(), ...s }; save();
      if (s.safe.count) {
        const m = await worker('move', '--report', s.report, '--level', 'safe');
        note(m.error ? `move failed: ${m.error}` : `moved ${m.moved} safe items (${gb(m.bytes)}) to stage1 — ${s.safe.brief} [${rep(s.safe.reportMd)}]`);
      }
      if (s.confirm.count && !state.pending.some((x) => x.kind === 'cleanup-confirm')) {
        ask('cleanup-confirm', `정리: ${s.confirm.count}개 항목 (${gb(s.confirm.bytes)})을 복구 가능한 휴지통으로 옮길까요?`,
          `내용: ${s.confirm.brief}\n보고서: ${s.confirm.reportMd}`, { report: s.report, reportMd: s.confirm.reportMd, brief: s.confirm.brief });
      }
      const a = await worker('age');
      if (a.error) return note(`age failed: ${a.error}`);
      for (const d of a.purgeDue || []) {
        if (state.pending.some((x) => x.kind === 'cleanup-purge' && x.payload.root === d.root)) continue;
        // the content report is written before the purge is asked, so the approval says what would be lost
        const pv = await worker('preview', '--root', d.root, '--days', d.days.join(','), '--reports', REPORTS);
        const detail = pv.error ? `되돌릴 수 없습니다 (보고서 실패: ${pv.error})` : `되돌릴 수 없습니다. 내용: ${pv.brief} (파일 ${pv.count}개)\n보고서: ${pv.reportMd}`;
        ask('cleanup-purge', `정리: ${d.root} 휴지통 ${d.days.join(', ')} (${gb(d.bytes)})을 완전히 삭제할까요?`, detail,
          { ...d, reportMd: pv.reportMd || null, brief: pv.brief || null });
      }
    })().catch((e) => note(e.message)).finally(() => { busy = null; });
    return busy;
  }
  // ---- NAS archive (nas_archive.py): old, idle experiment data → dNAS when a drive runs low ----
  //   config hubCleanup.nasArchive: { dest: "\\\\10.241.120.96\\…", roots: [...], drives: { K: { low_gb, target_gb } },
  //     min_idle_days: 90, min_file_mb: 1, keep_ext: [...], max_gb_per_run: 400, max_hours: 6, at: "02:00", auto: true }
  //   Daily at `at`: if a listed drive is below low_gb, plan; auto → run (copy, read back + sha256, then delete local),
  //   otherwise ask first. Each run writes a report and tells Telegram. Restore: POST /api/cleanup/archive/restore.
  const ARCH = path.join(DATA, 'nas-archive');
  const ARCH_CFG = path.join(DATA, 'nas-archive-config.json');
  const NOTIFY = path.join(api.baseDir, 'notify');
  function archCfg() {
    const a = C.nasArchive; if (!a || !a.dest) return null;
    const cfg = { ...a, state_dir: ARCH, protect: [...(C.protect || []), ...(a.protect || [])], hard_protect: [...(C.hard_protect || []), ...(a.hard_protect || [])] };
    delete cfg.at; delete cfg.auto;
    fs.mkdirSync(ARCH, { recursive: true });
    fs.writeFileSync(ARCH_CFG, JSON.stringify(cfg, null, 1));
    return cfg;
  }
  function archWorker(...args) {
    return new Promise((ok) => {
      const c = spawn(C.python || 'python', ['-X', 'utf8', path.join(api.dir, 'nas_archive.py'), ...args, '--config', ARCH_CFG], { windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
      let out = '', err = '';
      c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { err = (err + d).slice(-4000); });
      c.on('error', (e) => ok({ error: e.message }));
      c.on('exit', (code) => { try { ok(code === 0 ? JSON.parse(out.trim().split('\n').pop()) : { error: (err || out).trim().split('\n').pop() || `exit ${code}` }); } catch { ok({ error: 'bad worker output' }); } });
    });
  }
  const tell = (html) => { try { fs.mkdirSync(NOTIFY, { recursive: true }); fs.writeFileSync(path.join(NOTIFY, `nas-archive-${Date.now()}.json`), JSON.stringify({ html })); } catch {} };
  const escHtml = (t) => String(t).replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));
  function saveArchReport(r) {
    if (!r?.report) return null;
    fs.mkdirSync(REPORTS, { recursive: true });
    const f = path.join(REPORTS, `nas-archive-${r.dry ? 'plan' : 'run'}-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '')}.md`);
    fs.writeFileSync(f, r.report);
    return f;
  }
  let archBusy = null;
  function archive({ dry = false, why = 'schedule', quiet = false } = {}) {
    if (archBusy) return archBusy;
    archBusy = (async () => {
      if (!archCfg()) return { error: 'nasArchive not configured' };
      const r = await archWorker(dry ? 'plan' : 'run');
      const md = saveArchReport(r);
      state.archive = { at: Date.now(), dry, why, ok: !r.error && r.ok !== false, error: r.error || null, units: r.units?.length || 0,
        moved: r.moved_bytes || 0, plan: r.plan_bytes || 0, files: r.moved_files || 0, failed: r.failed?.length || 0, report: rep(md), stopped: r.stopped || null };
      save();
      if (r.error || r.ok === false) { note(`nas archive failed: ${r.error}`); if (!quiet) tell(`🗄 <b>NAS 보관 실패</b>\n${escHtml(r.error)}`); }
      else if (!dry && r.moved_files) {
        note(`nas archive: moved ${r.moved_files} files (${gb(r.moved_bytes)}) from ${r.units.length} folder(s) [${rep(md)}]`);
        const free = Object.entries(r.free_after || {}).map(([d, v]) => `${d}: ${v} GB`).join(', ');
        if (!quiet) tell(`🗄 <b>NAS 보관</b> ${gb(r.moved_bytes)} 옮김 (${r.units.length}개 폴더, 파일 ${r.moved_files}개)\n여유: ${escHtml(free)}${r.failed?.length ? `\n실패 ${r.failed.length}건 (로컬 그대로)` : ''}`);
      } else if (dry) note(`nas archive plan: ${r.units?.length || 0} folder(s), ${gb(r.plan_bytes)} [${rep(md)}]`);
      return { ...r, reportMd: rep(md) };
    })().catch((e) => { note(e.message); return { error: e.message }; }).finally(() => { archBusy = null; });
    return archBusy;
  }
  // steady mode: a short run every `every_min` minutes (it pauses itself while other traffic is high), one Telegram
  // summary a day instead of a message per run
  function steadyTick(a) {
    const now = Date.now(), every = Math.max(10, Number(a.every_min) || 30) * 60e3;
    const today = new Date().toLocaleDateString('sv-SE');
    state.archiveDays = state.archiveDays || {};
    if (new Date().getHours() >= 9) {     // yesterday's (and older) totals, once, in the morning
      for (const [day, s] of Object.entries(state.archiveDays)) {
        if (day >= today) continue;
        if (s.bytes || s.errors) tell(`🗄 <b>NAS 보관 (${day})</b> ${gb(s.bytes)} 옮김 · 파일 ${s.files}개 · ${s.runs}회 실행${s.errors ? ` · 오류 ${s.errors}회 (${escHtml(s.lastError || '')})` : ''}`);
        delete state.archiveDays[day];
      }
      save();
    }
    if (archBusy || now - (state.archiveSteadyAt || 0) < every) return;
    state.archiveSteadyAt = now; save();
    archive({ why: 'steady', quiet: true }).then((r) => {
      const s = state.archiveDays[today] = state.archiveDays[today] || { bytes: 0, files: 0, runs: 0, errors: 0 };
      s.runs++; s.bytes += r?.moved_bytes || 0; s.files += r?.moved_files || 0;
      if (r?.error || r?.ok === false) { s.errors++; s.lastError = r.error; }
      save();
    });
  }
  async function archiveTick() {
    const a = C.nasArchive; if (!a || !a.dest) return;
    if (a.steady) return steadyTick(a);
    if (!a.at) return;
    const now = new Date(), [hh, mm] = String(a.at).split(':').map(Number), today = now.toLocaleDateString('sv-SE');
    if (now.getHours() * 60 + now.getMinutes() < hh * 60 + mm || state.archiveDay === today) return;
    state.archiveDay = today; save();
    if (a.auto) return archive({ why: 'schedule' });
    if (state.pending.some((x) => x.kind === 'nas-archive')) return;
    const r = await archive({ dry: true, why: 'schedule' });
    if (r.units?.length) ask('nas-archive', `NAS 보관: ${r.units.length}개 폴더 ${gb(r.plan_bytes)}를 델타 NAS로 옮기고 로컬에서 지울까요?`,
      `NAS 사본을 다시 읽어 확인한 파일만 지웁니다.\n보고서: ${path.join(REPORTS, r.reportMd || '')}`, { reportMd: r.reportMd ? path.join(REPORTS, r.reportMd) : null, brief: `${r.units.length}개 폴더 · ${gb(r.plan_bytes)}` });
  }
  // approvals answered in Telegram (or here) → do it
  async function checkApprovals() {
    for (const p of [...state.pending]) {
      const a = readJson(path.join(APPROVALS, `${p.id}.json`), null);
      const st = a?.status || 'expired';
      if (st === 'pending') continue;
      state.pending = state.pending.filter((x) => x.id !== p.id); save();
      if (st !== 'approved') { note(`${p.kind}: ${st}`); continue; }
      if (p.kind === 'cleanup-confirm') { const m = await worker('move', '--report', p.payload.report, '--level', 'confirm'); note(m.error ? `move failed: ${m.error}` : `moved ${m.moved} confirmed items (${gb(m.bytes)}) to stage1`); }
      if (p.kind === 'nas-archive') archive({ why: 'approved' });
      if (p.kind === 'cleanup-purge') { const r = await worker('purge', '--root', p.payload.root, '--days', p.payload.days.join(',')); note(r.error ? `purge failed: ${r.error}` : `purged ${r.root} ${r.purged.join(', ')}`); }
    }
  }
  // the 정리 view's settings form → config.json hubCleanup (periods, never-delete extensions, each rule's days)
  function saveSettings(b) {
    const all = readJson(CONFIG_FILE, null);
    if (!all || !all.hubCleanup || !Array.isArray(all.hubCleanup.rules)) throw Object.assign(new Error('config.json has no hubCleanup'), { code: 409 });
    const h = all.hubCleanup;
    const days = (v, lo = 0) => { const n = Number(v); if (!Number.isFinite(n) || n < lo || n > 3650) throw Object.assign(new Error(`bad number: ${v}`), { code: 400 }); return Math.round(n); };
    if (b.min_age_days !== undefined) h.min_age_days = days(b.min_age_days);
    if (b.stage1_days !== undefined) h.stage1_days = days(b.stage1_days);
    if (b.stage2_days !== undefined) h.stage2_days = days(b.stage2_days);
    if (b.protect_ext !== undefined) {
      h.protect_ext = [...new Set(String(b.protect_ext).split(/[;,\s]+/).map((x) => x.trim().replace(/^\*?\.?/, '.').toLowerCase()).filter((x) => /^\.[\w.-]{1,20}$/.test(x)))];
    }
    if (b.schedule !== undefined) {   // "" = off, or { weekday: 0-6, at: "HH:MM" }
      if (!b.schedule) delete h.schedule;
      else {
        const wd = Number(b.schedule.weekday), at = String(b.schedule.at || '');
        if (!(wd >= 0 && wd <= 6) || !/^([01]?\d|2[0-3]):[0-5]\d$/.test(at)) throw Object.assign(new Error('schedule: weekday 0-6 and HH:MM'), { code: 400 });
        h.schedule = { weekday: wd, at };
      }
    }
    for (const r of Array.isArray(b.rules) ? b.rules : []) {
      const rule = h.rules[Number(r.index)];
      if (!rule || rule.name !== r.name) throw Object.assign(new Error(`rule ${r.index} changed meanwhile; reload`), { code: 409 });
      if (r.days !== undefined && r.days !== null && r.days !== '') rule.days = days(r.days);
    }
    const tmp = `${CONFIG_FILE}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(all, null, 2));
    fs.renameSync(tmp, CONFIG_FILE);
    refresh();
    note(`settings changed: min_age ${h.min_age_days}, trash ${h.stage1_days}+${h.stage2_days} days, protect_ext ${(h.protect_ext || []).join(' ') || '-'}, schedule ${h.schedule ? `${h.schedule.weekday} ${h.schedule.at}` : 'off'}`);
  }
  let timer = null;
  function tick() {
    checkApprovals().catch(() => {});
    refresh();
    archiveTick().catch((e) => note(`nas archive: ${e.message}`));
    const sc = C.schedule; if (!sc) return;
    const now = new Date(), [hh, mm] = String(sc.at || '03:00').split(':').map(Number);
    const wd = sc.weekday ?? 0, today = now.toLocaleDateString('sv-SE');
    if (now.getDay() !== wd || now.getHours() * 60 + now.getMinutes() < hh * 60 + mm || state.lastScheduled === today) return;
    state.lastScheduled = today; save();
    runAll();
  }
  return {
    enabled: true,
    overview: () => ({ hubCleanup: { pending: state.pending.length } }),
    start() { if (main && api.instance?.watchdog !== false) { timer = setInterval(tick, 60e3); timer.unref?.(); } },
    stop() { if (timer) clearInterval(timer); },
    async handleApi(p, url, req, res, body, send) {
      if (!p.startsWith('/api/cleanup')) return false;
      if (p === '/api/cleanup') {
        const report = state.last ? readJson(state.last.report, []) : [];
        // trash sizes walk every file in the trash: reuse them for two minutes (a fresh scan refreshes on the next view)
        if (!statusCache.v || Date.now() - statusCache.at > 120e3 || url.searchParams.has('fresh')) statusCache = { at: Date.now(), v: await worker('status') };
        const st = statusCache.v;
        const last = state.last && { ...state.last, safe: { ...state.last.safe, reportMd: rep(state.last.safe?.reportMd) }, confirm: { ...state.last.confirm, reportMd: rep(state.last.confirm?.reportMd) } };
        send(res, 200, { last, top: report.sort((a, b) => b.size - a.size).slice(0, 100),
          pending: state.pending.map(({ id, kind, title, payload, at }) => ({ id, kind, title, at, brief: payload?.brief || null, reportMd: rep(payload?.reportMd) })),
          history: state.history.slice(0, 20), trash: st.trash || [], error: st.error || null, schedule: C.schedule || null, main,
          settings: { protectExt: C.protect_ext || [], protect: C.protect || [], minAgeDays: C.min_age_days ?? 3, stage1Days: C.stage1_days ?? 14, stage2Days: C.stage2_days ?? 7,
            rules: C.rules.map((r, index) => ({ index, name: r.name || r.type, type: r.type, level: r.level, days: r.days ?? null, pattern: r.pattern ?? null, min_mb: r.min_mb ?? null })) } });
        return true;
      }
      // a content report (markdown) by file name; only files in this plugin's reports folder
      if (p === '/api/cleanup/report' && req.method === 'GET') {
        const name = path.basename(String(url.searchParams.get('name') || ''));
        if (!/\.md$/i.test(name)) { send(res, 400, { error: 'name of a .md report required' }); return true; }
        try { send(res, 200, { name, text: fs.readFileSync(path.join(REPORTS, name), 'utf8') }); } catch { send(res, 404, { error: 'no such report' }); }
        return true;
      }
      if (!main) { send(res, 403, { error: 'side hub instance: cleanup actions only on the main hub' }); return true; }
      if (p === '/api/cleanup/archive' && req.method === 'GET') {
        if (!archCfg()) { send(res, 200, { configured: false }); return true; }
        send(res, 200, { configured: true, busy: !!archBusy, last: state.archive || null, status: await archWorker('status'), at: C.nasArchive.at || null, auto: !!C.nasArchive.auto, steady: !!C.nasArchive.steady, everyMin: Number(C.nasArchive.every_min) || 30, yieldMb: C.nasArchive.yield_mb_s ?? 2 });
        return true;
      }
      if (p === '/api/cleanup/archive/run' && req.method === 'POST') {
        const b = await body(req);
        if (b.dry) { send(res, 200, await archive({ dry: true, why: 'manual' })); return true; }
        archive({ why: 'manual' }); send(res, 200, { ok: true, started: true }); return true;
      }
      if (p === '/api/cleanup/archive/restore' && req.method === 'POST') {
        const b = await body(req);
        if (!/^[a-z]:\\/i.test(String(b.folder || ''))) { send(res, 400, { error: 'folder (absolute path) required' }); return true; }
        if (!archCfg()) { send(res, 409, { error: 'nasArchive not configured' }); return true; }
        const r = await archWorker('restore', String(b.folder));
        if (!r.error) note(`nas archive: restored ${r.restored} file(s) (${gb(r.bytes)}) under ${b.folder}`);
        send(res, r.error ? 500 : 200, r); return true;
      }
      if (p === '/api/cleanup/run' && req.method === 'POST') { runAll(); send(res, 200, { ok: true }); return true; }
      if (p === '/api/cleanup/settings' && req.method === 'POST') {
        try { saveSettings(await body(req)); send(res, 200, { ok: true }); } catch (e) { send(res, e.code || 500, { error: e.message }); }
        return true;
      }
      if (p === '/api/cleanup/approve' && req.method === 'POST') {
        const b = await body(req);
        const pend = state.pending.find((x) => x.id === b.id);
        if (!pend) { send(res, 404, { error: 'no such request' }); return true; }
        const f = path.join(APPROVALS, `${pend.id}.json`), a = readJson(f, {});
        fs.writeFileSync(f, JSON.stringify({ ...a, status: b.approve ? 'approved' : 'denied', decidedAt: new Date().toISOString(), decidedBy: 'hub' }, null, 1));
        await checkApprovals();
        send(res, 200, { ok: true });
        return true;
      }
      if (p === '/api/cleanup/restore' && req.method === 'POST') {
        const b = await body(req);
        if (!String(b.text || '').trim()) { send(res, 400, { error: 'text required' }); return true; }
        const r = await worker('restore', '--text', String(b.text));
        if (!r.error) note(`restored ${r.restored.length} item(s) matching "${b.text}"`);
        send(res, r.error ? 500 : 200, r);
        return true;
      }
      send(res, 404, { error: 'unknown cleanup api' });
      return true;
    },
  };
};
