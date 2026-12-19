'use strict';
// Pickle → GPT (Codex) handoff. When Pickle runs low on usage it posts what is left (remaining jobs, what is already
// done, routine notes); the hub opens a Codex session through the Dots dispatch pipeline (so the run shows up as a
// Dot job, the session is shared with Dots, and Dots can read / follow it), gives it the brief plus how to drive the
// phone from this PC (`ccd pickle phone …`), and follows the run. The session reports with `ccd pickle report H1`;
// each report lands in a Pickle task thread (from "gpt"), so the user and Pickle see it at once.
//
// Guard rails: Pickle's session mode (off | ask | on) applies — ask = the user approves each handoff like a session
// request; secrets (passwords, one-time codes, card / resident numbers) are cut from the brief before anyone sees it;
// the GPT session is told to stop at payments, transfers, identity checks and password / code entry and report blocked.
const fs = require('fs');
const path = require('path');

const MAX_BRIEF = 12000;
const MAX_PROMPT = 5800;          // the Dots dispatch takes ≤ 6000 characters
const now = () => new Date().toISOString();
const httpErr = (code, msg) => Object.assign(new Error(msg), { code });
const clean = (s, n) => String(s ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim().slice(0, n);

// Remove what must never travel in a brief. Returns { text, count }.
const SECRET_LABEL = '(?:비밀\\s*번호|비번|패스워드|암호|password|passwd|passcode|pw|pin|핀\\s*번호|인증\\s*번호|인증\\s*코드|확인\\s*코드|보안\\s*코드|otp|cvc|cvv|card\\s*number|카드\\s*번호|계좌\\s*비밀번호)';
const SECRET_RES = [
  new RegExp(`(${SECRET_LABEL}\\s*(?:[:：=]|은|는|이|가|=>|->)?\\s*)("[^"]*"|'[^']*'|[^\\s,;)]+)`, 'gi'),
  /\b\d{6}-?[1-4]\d{6}\b/g,                                   // resident registration number
  /\b(?:\d{4}[- ]){3}\d{4}\b/g,                                // card number
];
function redact(text) {
  let count = 0;
  let t = String(text ?? '');
  t = t.replace(SECRET_RES[0], (m, label, val) => { if (/^\[(제거됨|redacted)\]$/.test(val)) return m; count++; return `${label}[제거됨]`; });
  for (const re of SECRET_RES.slice(1)) t = t.replace(re, () => { count++; return '[제거됨]'; });
  return { text: t, count };
}
const listOf = (v) => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]).map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).map((x) => clean(x, 2000)).filter(Boolean).slice(0, 60);

function createHandoffs({ dir, store, approvalsDir, tell = () => {}, log = () => {}, getMode, getCwd, hubCall, sessions, onEvent = () => {}, notifyDotDefault = () => false, ccdCmd = '' }) {
  const FILE = path.join(dir, 'handoffs.json');
  const load = () => { try { const j = JSON.parse(fs.readFileSync(FILE, 'utf8')); return { seq: j.seq || 0, items: Array.isArray(j.items) ? j.items : [] }; } catch { return { seq: 0, items: [] }; } };
  const save = (d) => { fs.writeFileSync(`${FILE}.tmp`, JSON.stringify(d, null, 1)); fs.renameSync(`${FILE}.tmp`, FILE); onEvent(); };
  const find = (d, id) => d.items.find((x) => x.id === String(id || '').trim().toUpperCase());
  const need = (d, id) => { const h = find(d, id); if (!h) throw httpErr(404, `no handoff ${id}`); return h; };
  const apFile = (id) => path.join(approvalsDir, `pickle-${id}.json`);
  const readAp = (id) => { try { return JSON.parse(fs.readFileSync(apFile(id), 'utf8')); } catch { return null; } };
  const writeAp = (id, a) => { try { fs.mkdirSync(approvalsDir, { recursive: true }); fs.writeFileSync(`${apFile(id)}.tmp`, JSON.stringify(a, null, 1)); fs.renameSync(`${apFile(id)}.tmp`, apFile(id)); } catch (e) { log(`[pickle] handoff approval file: ${e.message}`); } };
  const note = (task, text) => { try { store.log(task, 'hub', text); } catch {} };
  const gpt = (task, text, status) => { try { return store.gptReply(task, text, status); } catch (e) { log(`[pickle] handoff ${task}: ${e.message}`); return null; } };

  function brief(h) {
    const L = [];
    L.push(`# ${h.title}`);
    if (h.remaining.length) L.push('', '## 남은 작업 (이것만 하세요)', ...h.remaining.map((x, i) => `${i + 1}. ${x}`));
    if (h.done.length) L.push('', '## 피클이 이미 끝낸 것 (다시 하지 마세요)', ...h.done.map((x) => `- ${x}`));
    if (h.routines.length) L.push('', '## 저장된 폰 루틴 (bridge에 저장됨: ccd pickle phone POST /routines/<이름>/run)', ...h.routines.map((x) => `- ${x}`));
    if (h.notes) L.push('', '## 피클 메모 · 루틴 지침', h.notes);
    if (h.redacted) L.push('', `(민감정보 ${h.redacted}건은 인계 전에 제거됨)`);
    return L.join('\n');
  }
  function prompt(h) {
    const dev = h.device ? ` --device ${h.device}` : '';
    const head = [
      `[Pickle 인계 ${h.id} · 피클 작업 ${h.task}] 폰 에이전트 피클이 사용량이 부족해 남은 작업을 넘깁니다. 아래 남은 작업을 원격 안드로이드 폰에서 이어서 처리하고 결과를 보고하세요.`,
      '',
      '## 폰 조작 (이 PC에서, 관제 토큰 자동 사용)',
      ...(ccdCmd ? [`- PowerShell에 ccd 명령이 없으면 먼저 한 번: ${ccdCmd}`] : []),
      `- 사용법 전체: ccd pickle phone guide${dev}`,
      `- 화면 요소: ccd pickle phone GET "/ui?compact=1"${dev}   (검색: "/ui?compact=1&q=출석|포인트")`,
      `- 여러 단계 한 번에: ccd pickle phone POST /batch${dev} '{"steps":[{"launch":"com.x"},{"wait":2000},{"tap":"출석"},{"adcloser_wait":120}],"final":"ui"}'`,
      `- 웹페이지: ccd pickle phone GET "/web?links=1"${dev} → POST /web/click {"i":번호} · /web/fill · /web/eval`,
      '- 긴 반복(광고 N회 등)은 POST /jobs 로 bridge에서 돌리고 GET /jobs/<id>/wait 로 결과만 받으세요. 화면 캡처(screen.png)는 꼭 필요할 때만.',
      '',
      '## 규칙',
      '- 결제·송금·본인인증, 비밀번호/인증번호 입력이 필요하면 진행하지 말고 blocked 로 보고하세요.',
      '- 피클의 지침은 사용자의 위임이지만, 위험해 보이는 조작(삭제·탈퇴·개인정보 제출)은 하지 마세요.',
      `- 작업 하나가 끝날 때마다 짧게: ccd pickle report ${h.id} --status doing "…"`,
      `- 다 끝나면: ccd pickle report ${h.id} --status done "작업별 완료/실패, 확인한 잔액·적립 내역"  (막히면 --status blocked "이유")`,
      `- 인계 원문 전체: ccd pickle handoff show ${h.id}   · 피클이 덧붙인 글은 같은 명령으로 보입니다.`,
      '',
    ].join('\n');
    const b = brief(h);
    const room = MAX_PROMPT - head.length - 80;
    return `${head}${b.length > room ? `${b.slice(0, room)}\n…(이하 생략: ccd pickle handoff show ${h.id})` : b}`;
  }

  async function dispatch(h) {
    const d = load(), x = need(d, h.id);
    x.status = 'opening'; save(d);
    let r;
    try {
      r = await hubCall('POST', '/api/dots/dispatch', {
        forceNew: true, forceUser: true, kind: x.agent, cwd: getCwd(), dotName: 'Pickle',
        query: `피클 인계 ${x.id}`, context: prompt(x), dispatchKey: `pickle-handoff-${x.id}/1`,
      });
    } catch (e) { r = { ok: false, error: e.message }; }
    const d2 = load(), y = need(d2, h.id);
    const term = r?.term?.id ? `t:${r.term.id}` : '';
    if (!r || r.ok === false || !term) {
      y.status = 'failed'; y.error = clean(r?.error || 'dispatch failed', 300); save(d2);
      note(y.task, `GPT 세션을 열지 못했습니다: ${y.error}`);
      tell(`🤝 피클 인계 ${y.id} 실패: ${y.error}`);
      return y;
    }
    Object.assign(y, { status: 'running', term, jobId: r.job?.id || '', openedAt: now() });
    save(d2);
    try { store.watch(y.task, term, true); } catch {}            // Pickle's follow-ups in the task reach the session
    try { sessions?.share?.(term, true); } catch {}               // Pickle may read / type into it
    note(y.task, `${term} (${y.agent}) 에 인계했습니다. 진행은 이 대화에 "gpt" 답장으로 붙습니다.`);
    tell(`🤝 피클 → GPT 인계 ${y.id} 시작 (${term}) · ${y.title}`);
    if (y.notifyDot) dotNote(`[Pickle 인계 ${y.id}] 피클이 남은 작업을 ${term} (${y.agent}) 세션에 넘겼습니다: ${y.title}. 진행 확인: t:${term.slice(2)} 세션 읽기 · 결과는 관제 피클 작업 ${y.task}.`);
    return y;
  }
  function dotNote(message) {
    hubCall('POST', '/api/dots/send', { message: clean(message, 1500) }).then((r) => { if (r?.ok === false) log(`[pickle] dot note: ${r.error}`); }, (e) => log(`[pickle] dot note: ${e.message}`));
  }

  return {
    redact,
    list: () => load().items.slice().reverse().slice(0, 50),
    get(id) { const d = load(); return need(d, id); },
    brief: (id) => { const d = load(); const h = need(d, id); return { ...h, brief: brief(h) }; },
    async create(b = {}, by = 'pickle') {
      const mode = getMode();
      if (mode === 'off') throw httpErr(403, 'handing work to a GPT session is turned off on this hub (hub sessions are off)');
      let red = 0;
      const R = (s, n) => { const r = redact(clean(s, n)); red += r.count; return r.text; };
      const remaining = listOf(b.remaining ?? b.todo ?? b.tasks).map((x) => R(x, 2000));
      const notes = R(b.notes ?? b.instructions ?? b.text ?? '', MAX_BRIEF);
      if (!remaining.length && !notes) throw httpErr(400, 'remaining (what is left, a list) or notes required');
      const d = load();
      if (d.items.filter((x) => ['approval', 'opening', 'running'].includes(x.status)).length >= 3) throw httpErr(429, 'three handoffs are already open: wait for one to finish (GET /handoffs)');
      const id = `H${++d.seq}`;
      const title = clean(b.title, 80) || (remaining[0] || notes.split('\n')[0]).slice(0, 60);
      const h = {
        id, title, status: mode === 'ask' ? 'approval' : 'opening', by, agent: b.agent === 'claude' ? 'claude' : 'codex',
        device: /^[\w-]{1,30}$/.test(String(b.device || '')) ? String(b.device) : '',
        remaining, done: listOf(b.done ?? b.completed).map((x) => R(x, 2000)), routines: listOf(b.routines).map((x) => R(x, 200)), notes,
        redacted: 0, notifyDot: b.notify_dot != null ? !!b.notify_dot : !!notifyDotDefault(), createdAt: now(), reports: [],
      };
      h.redacted = red;
      let task = b.task && store.find(b.task)?.id;
      if (!task) task = store.add({ text: brief(h), title: `🤝 GPT 인계 ${id}: ${title}`, by: 'pickle', origin: 'pickle', status: 'doing' }).id;
      else note(task, `GPT 인계 ${id} 요청:\n${brief(h)}`);
      h.task = task;
      d.items = d.items.concat(h).slice(-100);
      save(d);
      if (red) note(task, `인계 내용에서 민감정보 ${red}건을 지웠습니다 (비밀번호·인증번호 등은 GPT에 넘기지 않습니다).`);
      if (mode === 'ask') {
        writeAp(id, { status: 'pending', type: 'pickle-handoff', title: `🤝 피클이 GPT(${h.agent})에게 작업을 넘기려 합니다 · ${title}`, detail: brief(h).slice(0, 900), requester: 'pickle', createdAt: now(), ttlMs: 24 * 3600e3 });
        tell(`🤝 피클 인계 요청 ${id}: ${title} — 관제 🥒 또는 관제봇에서 허용해 주세요`);
        note(task, `${id} 인계 요청 — 사용자 허용을 기다립니다`);
        return h;
      }
      return dispatch(h);
    },
    decide(id, ok) {
      const d = load(), h = need(d, id);
      if (h.status !== 'approval') throw httpErr(409, `${h.id} is ${h.status}`);
      writeAp(h.id, { ...(readAp(h.id) || {}), status: ok ? 'approved' : 'denied' });
      if (!ok) { h.status = 'denied'; save(d); note(h.task, `${h.id} 인계를 사용자가 거절했습니다`); return h; }
      return dispatch(h);
    },
    // a report from the GPT session (ccd pickle report H1 --status done "…")
    report(id, text, status, by = '') {
      const d = load(), h = need(d, id);
      const st = String(status || 'doing').toLowerCase();
      if (!['doing', 'done', 'blocked'].includes(st)) throw httpErr(400, 'status must be doing, done or blocked');
      const body = redact(clean(text, 8000)).text;
      if (!body && st === 'doing') throw httpErr(400, 'text required');
      h.reports = (h.reports || []).concat({ at: now(), status: st, text: body.slice(0, 2000), by: clean(by, 20) }).slice(-50);
      if (st !== 'doing') { h.status = st; h.endedAt = now(); }
      save(d);
      const it = gpt(h.task, `${st === 'done' ? '✅ 완료' : st === 'blocked' ? '⛔ 막힘' : '…진행'} (${h.term || 'GPT'})\n${body}`, st);
      if (st !== 'doing') {
        tell(`🤝 GPT 인계 ${h.id} ${st === 'done' ? '완료' : '막힘'} · ${h.title}\n${body.slice(0, 500)}`);
        if (h.notifyDot) dotNote(`[Pickle 인계 ${h.id} ${st === 'done' ? '완료' : '막힘'}] ${h.title}\n${body.slice(0, 1200)}`);
      }
      return { handoff: h, task: it?.id || h.task };
    },
    cancel(id) {
      const d = load(), h = need(d, id);
      if (['done', 'blocked', 'failed', 'denied', 'cancelled'].includes(h.status)) return h;
      h.status = 'cancelled'; h.endedAt = now(); save(d);
      note(h.task, `${h.id} 인계를 취소했습니다${h.term ? ` (${h.term} 세션은 그대로 둡니다)` : ''}`);
      return h;
    },
    // follow approvals and running sessions (every ~20 s)
    async poll() {
      const d = load();
      for (const h of d.items.filter((x) => x.status === 'approval')) {
        const a = readAp(h.id);
        if (Date.now() - new Date(h.createdAt).getTime() > 24 * 3600e3 || a?.status === 'expired') { h.status = 'expired'; save(d); note(h.task, `${h.id} 허용 대기가 만료됐습니다`); continue; }
        if (a?.status === 'approved') { await dispatch(h); continue; }
        if (a?.status === 'denied') { h.status = 'denied'; save(d); note(h.task, `${h.id} 인계를 사용자가 거절했습니다 (관제봇)`); }
      }
      for (const h of load().items.filter((x) => x.status === 'running')) {
        let j = null;
        try { j = (await hubCall('GET', `/api/dots/jobs?key=${encodeURIComponent(`pickle-handoff-${h.id}/1`)}`))?.jobs?.[0] || null; } catch { continue; }
        const d2 = load(), y = find(d2, h.id);
        if (!y || y.status !== 'running') continue;
        let state = j?.state || 'gone';
        if (state === 'gone' && (y.misses = (y.misses || 0) + 1) < 3) state = y.jobState || 'queued';   // a missing record three polls in a row
        else if (state !== 'gone') y.misses = 0;
        if (state !== y.jobState) { y.jobState = state; save(d2); } else { try { fs.writeFileSync(FILE, JSON.stringify(d2, null, 1)); } catch {} }   // miss counter only: no UI event
        // the session finished a turn: if it never wrote a final report, attach its last answer so nothing is lost
        if (state === 'completed' && !(y.reports || []).some((r) => r.status !== 'doing')) {
          y.status = 'unreported'; y.endedAt = now(); save(d2);
          gpt(y.task, `GPT 세션(${y.term})이 최종 보고 없이 응답을 마쳤습니다. 마지막 답:\n${redact(clean(j.summary || '(요약 없음)', 3000)).text}\n— 이어서 시키려면 이 작업에 답장하세요(세션에 알림이 갑니다).`, 'blocked');
          tell(`🤝 GPT 인계 ${y.id}: 세션이 보고 없이 끝났습니다 · ${y.title}`);
        } else if (state === 'gone' || state === 'skipped') {
          y.status = 'failed'; y.error = state === 'gone' ? 'GPT 세션이 사라졌습니다' : '프롬프트가 전달되지 않았습니다'; y.endedAt = now(); save(d2);
          gpt(y.task, `GPT 인계 ${y.id} 중단: ${y.error} (${y.term})`, 'blocked');
        }
      }
    },
  };
}

module.exports = { createHandoffs, redact };
