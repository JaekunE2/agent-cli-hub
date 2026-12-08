'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const SCHEMA_VERSION = 2;
const DOTS_ECHO_RE = /^\[Dots (?:지시|최종 정리)\s*·/;
const DOTS_MENTION_RE = /@dots\b/i;

function clampTurns(v, fallback = 50) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 1) return fallback;
  return Math.min(200, Math.floor(n));
}

function toMs(ts) {
  const n = Date.parse(ts);
  return Number.isFinite(n) ? n : 0;
}

function parseKeyValBlock(raw) {
  const fields = {};
  const promptLines = [];
  let inPrompt = false;
  for (const line of String(raw || '').split(/\r?\n/)) {
    if (!inPrompt) {
      const m = /^([a-zA-Z_][\w-]*)\s*:\s*(.*)$/.exec(line);
      if (m) {
        const key = m[1].toLowerCase();
        const val = m[2].trim();
        if (key === 'prompt' || key === 'text') {
          inPrompt = true;
          if (val) promptLines.push(val);
        } else {
          fields[key] = val;
        }
        continue;
      }
    }
    promptLines.push(line);
  }
  return { fields, prompt: promptLines.join('\n').trim() || String(raw || '').trim() };
}

function parseHubBlocks(text) {
  const src = String(text || '');
  const dispatches = [];
  const reads = [];
  const pickles = [];

  const scan = (tag, fn) => {
    const re = new RegExp('```' + tag + '\\s*\\r?\\n([\\s\\S]*?)```', 'gi');
    let m;
    while ((m = re.exec(src)) !== null) fn(m[1].trim());
  };

  scan('hub-dispatch', (raw) => {
    const { fields, prompt } = parseKeyValBlock(raw);
    if (prompt) dispatches.push({ target: fields.target || '', cwd: fields.cwd || '', kind: (fields.kind || '').toLowerCase(), prompt });
  });

  scan('hub-read', (raw) => {
    const { fields } = parseKeyValBlock(raw);
    const target = fields.target || '';
    const lines = Math.min(120, Math.max(10, Number(fields.lines || 40) || 40));
    if (target) reads.push({ target, lines });
  });

  scan('hub-pickle', (raw) => {
    const { fields, prompt } = parseKeyValBlock(raw);
    const action = (fields.action || (fields.task || fields.id ? 'say' : 'add')).toLowerCase();
    const task = (fields.task || fields.id || '').toUpperCase();
    const title = fields.title || '';
    if ((action === 'show' || action === 'done') && task) {
      pickles.push({ action, task, title, prompt });
    } else if (prompt) {
      pickles.push({ action: action === 'say' ? 'say' : 'add', task, title, prompt });
    }
  });

  return { dispatches, reads, pickles };
}

function formatSourceTag({ source, taskId = '', dotName = '', round = 1, maxTurns = 50 }) {
  if (source === 'pickle') {
    return `[Pickle 수집 데이터 · ${taskId || '작업'} · 왕복 ${round}/${maxTurns} · 출처:외부웹]`;
  }
  return `[Dots 지시 · ${dotName || 'Dot'} · 왕복 ${round}/${maxTurns} · 출처:Dots]`;
}

function pickleMsgKey(taskId, msg, idx) {
  const basis = `${msg?.from || ''}|${msg?.at || idx}|${String(msg?.text || '').slice(0, 120)}`;
  const hash = crypto.createHash('sha1').update(basis).digest('hex').slice(0, 10);
  return `${taskId}:${msg?.at || idx}:${hash}`;
}

class RelayEngine {
  constructor({ stateFile = '', hubCall, defaultMaxTurns = 50, debounceMs = 5000, nowFn = () => Date.now(), log = () => {} }) {
    this.stateFile = stateFile;
    this.hubCall = hubCall;
    this.debounceMs = Math.max(0, Number(debounceMs) || 0);
    this.nowFn = nowFn;
    this.log = log;
    this.pendingPickleBatches = new Map(); // taskId -> { title, texts: [], lastAtMs }
    this.state = this.freshState(defaultMaxTurns);
    this.load(defaultMaxTurns);
  }

  freshState(defaultMaxTurns = 50) {
    return {
      version: SCHEMA_VERSION,
      watermarkAt: new Date(this.nowFn()).toISOString(),
      paused: false,
      maxTurns: clampTurns(defaultMaxTurns, 50),
      activePickleTaskId: '',
      handledDotMsgIds: [],
      handledPickleMsgKeys: [],
      threads: {},
      events: [],
    };
  }

  load(defaultMaxTurns = 50) {
    if (!this.stateFile) return;
    try {
      const parsed = JSON.parse(fs.readFileSync(this.stateFile, 'utf8'));
      if (parsed && parsed.version === SCHEMA_VERSION && parsed.watermarkAt) {
        this.state = {
          ...this.freshState(defaultMaxTurns),
          ...parsed,
          version: SCHEMA_VERSION,
          maxTurns: clampTurns(parsed.maxTurns ?? defaultMaxTurns, defaultMaxTurns),
          handledDotMsgIds: Array.isArray(parsed.handledDotMsgIds) ? parsed.handledDotMsgIds.slice(-300) : [],
          handledPickleMsgKeys: Array.isArray(parsed.handledPickleMsgKeys) ? parsed.handledPickleMsgKeys.slice(-500) : [],
          threads: parsed.threads && typeof parsed.threads === 'object' ? parsed.threads : {},
          events: Array.isArray(parsed.events) ? parsed.events.slice(-60) : [],
        };
      } else {
        // Legacy or corrupt state: reset cleanly with current watermark so historical messages are never replayed
        this.state = this.freshState(parsed?.maxTurns ?? defaultMaxTurns);
        this.pushEvent('init', 'v2 워터마크 초기화 완료 (기존 과거 데이터 제외)');
        this.save();
      }
    } catch {
      this.pushEvent('init', 'v2 워터마크 초기화 완료 (새 연동 메시지부터 중계)');
      this.save();
    }
  }

  save() {
    if (!this.stateFile) return;
    try {
      fs.mkdirSync(path.dirname(this.stateFile), { recursive: true });
      const tmp = `${this.stateFile}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({
        ...this.state,
        handledDotMsgIds: this.state.handledDotMsgIds.slice(-300),
        handledPickleMsgKeys: this.state.handledPickleMsgKeys.slice(-500),
        events: this.state.events.slice(-60),
      }, null, 2));
      fs.renameSync(tmp, this.stateFile);
    } catch {}
  }

  pushEvent(type, detail) {
    this.state.events.push({ at: new Date(this.nowFn()).toISOString(), type, detail });
    if (this.state.events.length > 60) this.state.events = this.state.events.slice(-60);
  }

  ensureThread(taskId, { dotId = '', origin = 'dots', linkedAt = '' } = {}) {
    const key = String(taskId || '').toUpperCase();
    const nowIso = new Date(this.nowFn()).toISOString();
    if (!this.state.threads[key]) {
      this.state.threads[key] = {
        taskId: key,
        dotId: dotId || '',
        origin,
        linkedAt: linkedAt || nowIso,
        round: 0,
        state: origin === 'dots' ? 'waiting_pickle' : 'waiting_dots',
        updatedAt: nowIso,
      };
    } else if (dotId && !this.state.threads[key].dotId) {
      this.state.threads[key].dotId = dotId;
    }
    return this.state.threads[key];
  }

  setConfig({ maxTurns, paused } = {}) {
    if (maxTurns !== undefined) this.state.maxTurns = clampTurns(maxTurns, this.state.maxTurns);
    if (typeof paused === 'boolean') this.state.paused = paused;
    this.save();
    return this.status();
  }

  toggleThread(taskId, paused) {
    const th = this.ensureThread(taskId);
    const isPaused = th.state === 'paused_user' || th.state === 'paused_limit' || th.state === 'paused_manual';
    const nextPaused = typeof paused === 'boolean' ? paused : !isPaused;
    th.state = nextPaused ? 'paused_manual' : 'waiting_pickle';
    if (!nextPaused) this.state.activePickleTaskId = th.taskId;
    th.updatedAt = new Date(this.nowFn()).toISOString();
    this.pushEvent('thread', `${th.taskId} ${nextPaused ? '일시정지' : '재개'}`);
    this.save();
    return th;
  }

  resetThread(taskId) {
    const th = this.ensureThread(taskId);
    th.round = 0;
    th.state = 'waiting_pickle';
    th.linkedAt = new Date(this.nowFn()).toISOString();
    th.updatedAt = th.linkedAt;
    this.pendingPickleBatches.delete(th.taskId);
    this.pushEvent('thread', `${th.taskId} 왕복 카운트 초기화`);
    this.save();
    return th;
  }

  status() {
    return {
      version: this.state.version,
      watermarkAt: this.state.watermarkAt,
      paused: this.state.paused,
      maxTurns: this.state.maxTurns,
      threads: Object.values(this.state.threads).map((t) => ({
        ...t,
        turn: t.round,
        paused: t.state.startsWith('paused_'),
      })),
      events: this.state.events.slice(-25).reverse(),
    };
  }

  async tick() {
    if (this.state.paused) return { ok: true, paused: true };
    const wmMs = toMs(this.state.watermarkAt);
    const dotRes = await this.hubCall('/api/dots/messages', { method: 'POST', body: { limit: 12, fresh: true } }).catch(() => null);
    const pkRes = await this.hubCall('/api/plugins/pickle', { method: 'GET' }).catch(() => null);

    if (dotRes?.ok && Array.isArray(dotRes.messages)) {
      const dotId = dotRes.dotId || '';
      const dotName = dotRes.name || 'Dot';
      for (const m of dotRes.messages) {
        if (!m?.id) continue;
        if (this.state.handledDotMsgIds.includes(m.id)) continue;
        const msgMs = toMs(m.createdAt);
        if (msgMs > 0 && msgMs <= wmMs) {
          this.state.handledDotMsgIds.push(m.id);
          continue;
        }
        this.state.handledDotMsgIds.push(m.id);
        if (m.from === 'user') {
          const txt = String(m.text || '').trim();
          const isRelayInjected = /^\[(?:Pickle\s|Hub|Dots|연속\s*왕복|Agent\s*CLI\s*Hub)/i.test(txt);
          if (txt && !isRelayInjected) {
            let pausedAny = false;
            for (const th of Object.values(this.state.threads)) {
              if (th.state === 'waiting_dots' || th.state === 'waiting_pickle') {
                th.state = 'paused_user';
                th.updatedAt = new Date(this.nowFn()).toISOString();
                pausedAny = true;
              }
            }
            if (pausedAny) {
              this.state.activePickleTaskId = '';
              this.pushEvent('pause', 'Dots 사용자 직접 대화 감지 → Pickle 자동 중계 일시정지');
            }
          }
          continue;
        }
        if (m.from !== 'dot') continue;
        await this.handleDotMessage(m, { dotId, dotName });
      }
    }

    if (pkRes && Array.isArray(pkRes.items)) {
      for (const it of pkRes.items) {
        await this.handlePickleItem(it, wmMs);
      }
    }

    await this.flushPickleBatches();
    this.save();
    return { ok: true };
  }

  async handleDotMessage(msg, { dotId, dotName }) {
    const { dispatches, reads, pickles } = parseHubBlocks(msg.text);

    for (const blk of dispatches) {
      const isNew = /^(new|새\s*세션)$/i.test(blk.target);
      const tidMatch = /^t:(\d+)$/i.exec(blk.target);
      const res = await this.hubCall('/api/dots/dispatch', {
        method: 'POST',
        body: {
          dotName,
          ...(isNew ? { forceNew: true } : {}),
          ...(tidMatch ? { termId: tidMatch[1] } : {}),
          ...(!isNew && !tidMatch && blk.target ? { query: blk.target } : {}),
          ...(blk.cwd ? { cwd: blk.cwd } : {}),
          ...(blk.kind ? { kind: blk.kind } : {}),
          context: `[ChatGPT Dot(${dotName}) 백그라운드 지시]\n${blk.prompt}`,
        },
      }).catch((e) => ({ ok: false, error: e.message }));
      this.pushEvent('dot->hub', res?.ok ? `지시 전달: ${blk.target || '자동'}` : `지시 실패: ${res?.error || '오류'}`);
    }

    for (const rblk of reads) {
      const tidMatch = /^t:(\d+)$/i.exec(rblk.target);
      const res = await this.hubCall('/api/dots/read-session', {
        method: 'POST',
        body: {
          ...(tidMatch ? { termId: tidMatch[1] } : { query: rblk.target }),
          lines: rblk.lines,
        },
      }).catch((e) => ({ ok: false, error: e.message }));
      if (res?.ok) {
        const label = res.term?.customTitle || res.term?.title || `t:${res.term?.id || '?'}`;
        await this.hubCall('/api/dots/send', {
          method: 'POST',
          body: {
            ...(dotId ? { dotId } : {}),
            includeHubSessions: false,
            message: `[Hub 세션 화면 (${label}, t:${res.term?.id})]\n\`\`\`\n${res.screen || '(출력 없음)'}\n\`\`\``,
          },
        }).catch(() => {});
        this.pushEvent('hub->dot', `화면 회신: t:${res.term?.id}`);
      }
    }

    // If a Pickle thread is actively awaiting Dots's feedback and Dot replied in plain text (without hub-pickle):
    // forward Dot's feedback to Pickle WITHOUT prematurely closing the thread (only explicit action:done or Pickle done finishes it)
    const activeTid = this.state.activePickleTaskId
      || Object.values(this.state.threads).find((t) => t.state === 'waiting_dots')?.taskId
      || '';
    if (!pickles.length && !dispatches.length && !reads.length && activeTid) {
      const th = this.state.threads[activeTid];
      if (th && th.state === 'waiting_dots') {
        const replyTxt = String(msg.text || '').trim();
        if (replyTxt) {
          const isExplicitDone = /\[(?:최종\s*완료|협업\s*종료|마무리\s*완료)\]/.test(replyTxt);
          if (isExplicitDone) {
            th.state = 'finished';
            this.state.activePickleTaskId = '';
            await this.hubCall('/api/plugins/pickle/say', {
              method: 'POST',
              body: { id: th.taskId, text: `[Dots 최종 정리 · ${dotName} · 출처:Dots]\n${replyTxt}`, by: 'dots' },
            }).catch(() => {});
            this.pushEvent('finish', `${th.taskId} Dots 최종 완료로 라운드 마무리 (총 ${th.round}왕복)`);
          } else {
            if (th.origin === 'pickle' && th.state === 'waiting_dots') th.round += 1;
            th.state = th.round >= this.state.maxTurns ? 'paused_limit' : 'waiting_pickle';
            const displayRound = Math.max(1, th.round);
            const tag = formatSourceTag({ source: 'dots', dotName, round: displayRound, maxTurns: this.state.maxTurns });
            await this.hubCall('/api/plugins/pickle/say', {
              method: 'POST',
              body: { id: th.taskId, text: `${tag}\n${replyTxt}`, by: 'dots' },
            }).catch(() => {});
            this.pushEvent('dot->pickle', `${th.taskId} Dots 피드백 전달 (${th.round}/${this.state.maxTurns}왕복)`);
          }
          th.updatedAt = new Date(this.nowFn()).toISOString();
        }
      }
      return;
    }

    for (const pblk of pickles) {
      if (pblk.action === 'done' && pblk.task) {
        const th = this.state.threads[pblk.task];
        if (th) {
          th.state = 'finished';
          th.updatedAt = new Date(this.nowFn()).toISOString();
          if (this.state.activePickleTaskId === th.taskId) this.state.activePickleTaskId = '';
          if (pblk.prompt) {
            await this.hubCall('/api/plugins/pickle/say', {
              method: 'POST',
              body: { id: th.taskId, text: `[Dots 최종 정리 · ${dotName} · 출처:Dots]\n${pblk.prompt}`, by: 'dots' },
            }).catch(() => {});
          }
          this.pushEvent('finish', `${th.taskId} hub-pickle done으로 마무리 (총 ${th.round}왕복)`);
        }
        continue;
      }
      if (pblk.action === 'show' && pblk.task) {
        // Read-only lookup: never increments round counter or creates a loop
        const res = await this.hubCall(`/api/plugins/pickle/show/${encodeURIComponent(pblk.task)}`, { method: 'GET' }).catch(() => null);
        if (res?.item) {
          const msgs = (res.item.messages || []).slice(-6).map((x) => `- [${x.from}] ${x.text}`).join('\n');
          const files = (res.files || []).map((f) => `@${f.id} ${f.name} (${f.path})`).join('\n');
          await this.hubCall('/api/dots/send', {
            method: 'POST',
            body: {
              ...(dotId ? { dotId } : {}),
              includeHubSessions: false,
              message: `[Pickle 조회 결과 · ${res.item.id} · 출처:외부웹 · 상태:${res.item.status}]\n${msgs || res.item.text}${files ? `\n\n[첨부파일]\n${files}` : ''}`,
            },
          }).catch(() => {});
          this.pushEvent('show', `${res.item.id} 단순 조회 전달 (왕복 미포함)`);
        }
        continue;
      }

      if (pblk.action === 'add') {
        const nowIso = new Date(this.nowFn()).toISOString();
        const tag = formatSourceTag({ source: 'dots', dotName, round: 1, maxTurns: this.state.maxTurns });
        const created = await this.hubCall('/api/plugins/pickle/add', {
          method: 'POST',
          body: {
            title: pblk.title || pblk.prompt.split('\n')[0].slice(0, 60),
            text: `${tag}\n${pblk.prompt}`,
            by: 'dots',
          },
        }).catch((e) => ({ ok: false, error: e.message }));
        if (created?.item?.id) {
          const th = this.ensureThread(created.item.id, { dotId, origin: 'dots', linkedAt: nowIso });
          th.round = 0;
          th.state = 'waiting_pickle';
          th.linkedAt = nowIso;
          th.updatedAt = nowIso;
          this.state.activePickleTaskId = th.taskId;
          this.pushEvent('dot->pickle', `새 작업 등록 ${th.taskId} (응답 대기 중)`);
          await this.hubCall('/api/dots/send', {
            method: 'POST',
            body: {
              ...(dotId ? { dotId } : {}),
              includeHubSessions: false,
              message: `[Hub→Pickle 등록 완료] 작업 ID: ${th.taskId} — Pickle 응답이 도착하면 자동으로 전달합니다 (상한 ${this.state.maxTurns}왕복).`,
            },
          }).catch(() => {});
        } else {
          this.pushEvent('dot->pickle', `등록 실패: ${created?.error || '오류'}`);
        }
        continue;
      }

      if (pblk.action === 'say' && pblk.task) {
        const nowIso = new Date(this.nowFn()).toISOString();
        const th = this.ensureThread(pblk.task, { dotId, origin: 'dots', linkedAt: nowIso });
        if (th.state === 'finished') {
          th.round = 0;
          th.linkedAt = nowIso;
          th.state = 'waiting_pickle';
        } else if (th.state === 'paused_user') {
          th.state = 'waiting_pickle';
        }
        if (th.state === 'paused_manual' || th.state === 'paused_limit' || th.round >= this.state.maxTurns) {
          if (th.round >= this.state.maxTurns) th.state = 'paused_limit';
          this.pushEvent('limit', `${th.taskId} 상한(${this.state.maxTurns}왕복) 또는 일시정지로 전송 보류`);
          await this.hubCall('/api/dots/send', {
            method: 'POST',
            body: {
              ...(dotId ? { dotId } : {}),
              includeHubSessions: false,
              message: `[연속 왕복 상한(${this.state.maxTurns}왕복) 도달] ${th.taskId} 자동 중계가 일시정지되었습니다. Dot 정보에서 재개하거나 상한을 변경해 주세요.`,
            },
          }).catch(() => {});
          continue;
        }
        // If Pickle originated this turn (waiting_dots), sending Dots's follow-up completes 1 round-trip
        if (th.origin === 'pickle' && th.state === 'waiting_dots') {
          th.round += 1;
        }
        th.state = 'waiting_pickle';
        th.updatedAt = nowIso;
        this.state.activePickleTaskId = th.taskId;
        const displayRound = Math.max(1, th.round);
        const tag = formatSourceTag({ source: 'dots', dotName, round: displayRound, maxTurns: this.state.maxTurns });
        const said = await this.hubCall('/api/plugins/pickle/say', {
          method: 'POST',
          body: { id: th.taskId, text: `${tag}\n${pblk.prompt}`, by: 'dots' },
        }).catch((e) => ({ ok: false, error: e.message }));
        this.pushEvent('dot->pickle', said?.ok ? `${th.taskId} 후속 지시 (${th.round}/${this.state.maxTurns}왕복)` : `${th.taskId} 지시 실패: ${said?.error || '오류'}`);
      }
    }
  }

  async handlePickleItem(item, wmMs) {
    const taskId = String(item?.id || '').toUpperCase();
    if (!taskId) return;
    // Never touch completed or dropped Pickle tasks
    if (item.status === 'done' || item.status === 'dropped') return;

    const existing = this.state.threads[taskId];
    const msgs = Array.isArray(item.messages) ? item.messages : [];
    const linkedMs = existing ? Math.max(wmMs, toMs(existing.linkedAt)) : wmMs;

    for (let idx = 0; idx < msgs.length; idx++) {
      const m = msgs[idx];
      const key = pickleMsgKey(taskId, m, idx);
      if (this.state.handledPickleMsgKeys.includes(key)) continue;

      const msgMs = toMs(m?.at);
      // Strict watermark: never replay historical messages from before relay start or thread link
      if (msgMs > 0 && msgMs <= linkedMs) {
        this.state.handledPickleMsgKeys.push(key);
        continue;
      }

      this.state.handledPickleMsgKeys.push(key);
      const txt = String(m?.text || '').trim();

      // Self-echo guard: ignore messages written by this relay (even if stored as from:'me')
      if (DOTS_ECHO_RE.test(txt)) continue;

      // Direct user message in Pickle
      if (m?.from === 'user' || m?.from === 'me' || m?.from === 'hub') {
        if (DOTS_MENTION_RE.test(txt)) {
          const th = this.ensureThread(taskId, { origin: 'pickle', linkedAt: m.at || new Date(this.nowFn()).toISOString() });
          if (th.state === 'finished') th.round = 0;
          th.state = 'waiting_dots';
          th.updatedAt = new Date(this.nowFn()).toISOString();
          this.state.activePickleTaskId = taskId;
          const tag = formatSourceTag({ source: 'pickle', taskId, round: Math.max(1, th.round), maxTurns: this.state.maxTurns });
          await this.hubCall('/api/dots/send', {
            method: 'POST',
            body: {
              ...(th.dotId ? { dotId: th.dotId } : {}),
              includeHubSessions: false,
              message: `${tag}\n제목: ${item.title || taskId}\n${txt}`,
            },
          }).catch(() => {});
          this.pushEvent('pickle->dot', `${taskId} @dots 요청 전달 (${th.round}/${this.state.maxTurns}왕복)`);
        } else if (existing && !existing.state.startsWith('paused_') && existing.state !== 'finished') {
          existing.state = 'paused_user';
          existing.updatedAt = new Date(this.nowFn()).toISOString();
          this.pendingPickleBatches.delete(taskId);
          this.pushEvent('pause', `${taskId} 사용자 직접 개입으로 자동 중계 일시정지`);
        }
        continue;
      }

      if (m?.from !== 'pickle') continue;

      // Only relay explicitly linked tasks or messages explicitly mentioning @dots
      const explicitTag = DOTS_MENTION_RE.test(txt) || (DOTS_MENTION_RE.test(item.request || item.text) && toMs(item.createdAt) > wmMs);
      if (!existing && !explicitTag) continue;

      const th = existing || this.ensureThread(taskId, { origin: 'pickle', linkedAt: m.at || new Date(this.nowFn()).toISOString() });
      if (explicitTag && (th.state === 'finished' || th.state === 'paused_user')) {
        if (th.state === 'finished') th.round = 0;
        th.state = 'waiting_pickle';
      }
      if (th.state.startsWith('paused_') || th.state === 'finished') continue;
      if (th.round >= this.state.maxTurns) {
        th.state = 'paused_limit';
        this.pushEvent('limit', `${taskId} 왕복 상한(${this.state.maxTurns}) 도달`);
        continue;
      }

      // Buffer consecutive Pickle replies within debounceMs so progress pings + final answer become 1 round-trip
      const batch = this.pendingPickleBatches.get(taskId) || { title: item.title || taskId, texts: [], lastAtMs: 0 };
      if (txt) batch.texts.push(txt);
      batch.lastAtMs = this.nowFn();
      this.pendingPickleBatches.set(taskId, batch);
    }
  }

  async flushPickleBatches() {
    const nowMs = this.nowFn();
    for (const [taskId, batch] of [...this.pendingPickleBatches.entries()]) {
      if (nowMs - batch.lastAtMs < this.debounceMs) continue;
      this.pendingPickleBatches.delete(taskId);
      const th = this.state.threads[taskId];
      if (!th || th.state.startsWith('paused_') || th.state === 'finished') continue;
      if (th.round >= this.state.maxTurns) {
        th.state = 'paused_limit';
        continue;
      }

      // Increment round strictly once per completed Dots -> Pickle -> Dots turn
      // (only when transitioning from waiting_pickle -> waiting_dots, so multiple delayed Pickle messages don't double-count)
      if (th.state === 'waiting_pickle') {
        th.round += 1;
      }
      th.state = th.round >= this.state.maxTurns ? 'paused_limit' : 'waiting_dots';
      th.updatedAt = new Date(nowMs).toISOString();
      this.state.activePickleTaskId = th.state === 'waiting_dots' ? taskId : '';

      const combined = batch.texts.join('\n\n---\n\n');
      const tag = formatSourceTag({ source: 'pickle', taskId, round: th.round, maxTurns: this.state.maxTurns });
      const limitNote = th.state === 'paused_limit'
        ? `\n\n[안내: 연속 왕복 상한(${this.state.maxTurns}왕복)에 도달해 이 작업의 자동 중계를 일시정지했습니다.]`
        : '';

      const sent = await this.hubCall('/api/dots/send', {
        method: 'POST',
        body: {
          ...(th.dotId ? { dotId: th.dotId } : {}),
          includeHubSessions: false,
          message: `${tag}\n제목: ${batch.title}\n${combined}${limitNote}`,
        },
      }).catch((e) => ({ ok: false, error: e.message }));
      this.pushEvent('pickle->dot', sent?.ok ? `${taskId} 응답 전달 (${th.round}/${this.state.maxTurns}왕복)` : `${taskId} 전달 실패: ${sent?.error || '오류'}`);
    }
  }
}

module.exports = {
  SCHEMA_VERSION,
  clampTurns,
  parseHubBlocks,
  formatSourceTag,
  RelayEngine,
};
