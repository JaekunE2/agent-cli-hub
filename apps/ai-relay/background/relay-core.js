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
    } else if (prompt && (action === 'add' || (action === 'say' && task))) {
      pickles.push({ action, task, title, prompt });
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
    this.state.watermarkAt = new Date(this.nowFn()).toISOString();
    this.connection = {};
    this.generation = 0;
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
        // Restore only the unsent debounce window. In-flight sends already have a delivery guard.
        for (const [id, batch] of Object.entries(parsed.pendingPickleBatches || {})) {
          const thread = this.state.threads[id];
          if (!thread || thread.taskId !== id || thread.state.startsWith('paused_') || thread.state === 'finished') continue;
          if (batch?.dotId !== thread.dotId || !Number.isFinite(batch.lastAtMs) || !Array.isArray(batch.texts)
              || !batch.texts.length || !batch.texts.every(text => typeof text === 'string')) continue;
          this.pendingPickleBatches.set(id, batch);
        }
        delete this.state.pendingPickleBatches;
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
    this.state.handledDotMsgIds = this.state.handledDotMsgIds.slice(-300);
    this.state.handledPickleMsgKeys = this.state.handledPickleMsgKeys.slice(-500);
    if (!this.stateFile) return;
    try {
      fs.mkdirSync(path.dirname(this.stateFile), { recursive: true });
      const tmp = `${this.stateFile}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({
        ...this.state,
        pendingPickleBatches: Object.fromEntries(this.pendingPickleBatches),
        handledDotMsgIds: this.state.handledDotMsgIds.slice(-300),
        handledPickleMsgKeys: this.state.handledPickleMsgKeys.slice(-500),
        events: this.state.events.slice(-60),
      }, null, 2), { mode: 0o600 });
      fs.renameSync(tmp, this.stateFile);
    } catch { throw Error('릴레이 상태를 저장할 수 없어 전송을 보류합니다.'); }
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
    if (typeof paused === 'boolean' && this.state.paused !== paused) {
      this.generation++;
      this.state.paused = paused;
      this.pendingPickleBatches.clear();
      this.state.watermarkAt = new Date(this.nowFn()).toISOString();
    }
    this.save();
    return this.status();
  }

  toggleThread(taskId, paused) {
    const th = this.ensureThread(taskId);
    const isPaused = th.state.startsWith('paused_');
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
      connection: this.connection,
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
    const generation=this.generation;
    this.interrupted=()=>generation!==this.generation || this.state.paused;
    const wmMs = toMs(this.state.watermarkAt);
    const dotRes = await this.hubCall('/api/dots/messages', { method: 'POST', body: { limit: 12, fresh: true } }).catch(() => null);
    const pkRes = await this.hubCall('/api/plugins/pickle', { method: 'GET' }).catch(() => null);

    if (this.interrupted()) return {ok:true,paused:this.state.paused};
    const error = !dotRes?.ok || !Array.isArray(dotRes.messages) ? 'Dots 메시지 조회 실패'
      : !Array.isArray(pkRes?.items) ? 'Pickle 작업 조회 실패' : '';
    if (this.connection.error !== error && (error || this.connection.error)) this.pushEvent('connection', error || '연결 복구');
    this.connection = { at:this.nowFn(), error };
    if (error) { this.save(); return { ok:false, error }; }

    if (dotRes.relayKey && this.state.relayKey !== dotRes.relayKey) {
      if (this.state.relayKey) {
        for (const thread of Object.values(this.state.threads)) {
          if (!['paused_manual','paused_delivery','paused_limit','finished'].includes(thread.state)) thread.state='paused_target';
          thread.dotId='';
        }
        this.state.activePickleTaskId='';
        this.state.watermarkAt=new Date(this.nowFn()).toISOString();
        this.pendingPickleBatches.clear();
        this.pushEvent('pause','기본 계정 또는 Dot 변경 · 기존 작업의 자동 중계를 보류했습니다.');
        this.state.relayKey=dotRes.relayKey;
        this.save();
        return {ok:true};
      }
      this.state.relayKey=dotRes.relayKey;
    }
    if (dotRes.ok) {
      const dotId = dotRes.dotId || '';
      const dotName = dotRes.name || 'Dot';
      for (const m of [...dotRes.messages].sort((a,b) => toMs(a.createdAt)-toMs(b.createdAt))) {
        if(this.interrupted()) return {ok:true};
        if (!m?.id) continue;
        if (this.state.handledDotMsgIds.includes(m.id)) continue;
        const msgMs = toMs(m.createdAt);
        if (msgMs <= wmMs) {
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
        this.save();
        await this.handleDotMessage(m, { dotId, dotName });
      }
    }

    if (pkRes && Array.isArray(pkRes.items)) {
      for (const it of pkRes.items) {
        if(this.interrupted()) return {ok:true};
        await this.handlePickleItem(it, wmMs);
      }
    }

    await this.flushPickleBatches();
    this.save();
    return { ok: true };
  }

  async deliver(route, options, th) {
    if(this.interrupted?.()) return false;
    const stage = th?.state;
    if (th) th.state = 'paused_delivery';
    this.save();
    try {
      if (route === '/api/dots/send' && this.state.relayKey) options.body.relayKey=this.state.relayKey;
      const result = await this.hubCall(route,options);
      if (!result?.ok) throw Error();
      if (th && th.state === 'paused_delivery') th.state = stage;
      return true;
    } catch {
      const target = route.endsWith('/say') ? 'Pickle' : 'Dots';
      this.pushEvent('delivery', (th?.taskId || '') + ' → ' + target + ' 전달 확인 실패 · 상대 대화 확인 후 재개하세요.');
      if (th && this.state.activePickleTaskId === th.taskId) this.state.activePickleTaskId = '';
      return false;
    } finally { this.save(); }
  }

  async handleDotMessage(msg, { dotId, dotName }) {
    if (msg.relay || /\[AI Relay [a-f0-9]{12}\]/i.test(msg.text)) return;
    const { dispatches, reads, pickles } = parseHubBlocks(msg.text);

    for (const [index,blk] of dispatches.entries()) {
      if (!msg.hubTarget || blk.target?.toLowerCase() !== msg.hubTarget) continue;
      if(this.interrupted?.()) return;
      const isNew = /^(new|새\s*세션)$/i.test(blk.target);
      const tidMatch = /^t:(\d+)$/i.exec(blk.target);
      const res = await this.hubCall('/api/dots/dispatch', {
        method: 'POST',
        body: {
          dotName, dispatchKey: msg.id + '/' + index,
          ...(isNew ? { forceNew: true } : blk.target ? {requireExisting:true} : {}),
          ...(tidMatch ? { termId: tidMatch[1] } : {}),
          ...(!isNew && !tidMatch && blk.target ? { query: blk.target } : {}),
          ...(blk.cwd ? { cwd: blk.cwd } : {}),
          ...(blk.kind ? { kind: blk.kind } : {}),
          context: `[ChatGPT Dot(${dotName}) 자동 지시]\n${blk.prompt}`,
        },
      }).catch((e) => ({ ok: false, error: e.message }));
      this.pushEvent('dot->hub', res?.ok ? `지시 전달: ${blk.target || '자동'}` : `지시 실패: ${res?.error || '오류'}`);
    }

    for (const rblk of reads) {
      if (!msg.hubTarget || rblk.target?.toLowerCase() !== msg.hubTarget) continue;
      if(this.interrupted?.()) return;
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
        if (!await this.deliver('/api/dots/send', {
          method: 'POST',
          body: {
            ...(dotId ? { dotId } : {}),
            includeHubSessions: false,
            message: `[Hub 세션 화면 (${label}, t:${res.term?.id})]\n\`\`\`\n${res.screen || '(출력 없음)'}\n\`\`\``,
          },
        }, null)) continue;
        this.pushEvent('hub->dot', `화면 회신: t:${res.term?.id}`);
      }
    }

    // If a Pickle thread is actively awaiting Dots's feedback and Dot replied in plain text (without hub-pickle):
    // Forward ordinary feedback only while awaiting it. An explicit completion also ends the active thread while Pickle is working.
    const waiting = Object.values(this.state.threads).filter(t => t.state === 'waiting_dots');
    if (!pickles.length && !dispatches.length && !reads.length && waiting.length > 1) {
      this.pushEvent('pause','여러 작업이 답변을 기다립니다. hub-pickle에 task를 지정하세요.');
      return;
    }
    const activeTid = waiting[0]?.taskId || this.state.activePickleTaskId;
    if (!pickles.length && !dispatches.length && !reads.length && activeTid) {
      const th = this.state.threads[activeTid];
      const replyTxt = String(msg.text || '').trim();
      const isExplicitDone = /\[(?:최종\s*완료|협업\s*종료|마무리\s*완료)\]/.test(replyTxt);
      if (replyTxt && (th?.state === 'waiting_dots' || (isExplicitDone && th?.state === 'waiting_pickle'))) {
        if (isExplicitDone) {
          th.state = 'finished';
          this.state.activePickleTaskId = '';
          if (!await this.deliver('/api/plugins/pickle/say', {
            method: 'POST',
            body: { id: th.taskId, text: `[Dots 최종 정리 · ${dotName} · 출처:Dots]\n${replyTxt}`, by: 'dots' },
          }, th)) return;
          this.pushEvent('finish', `${th.taskId} Dots 최종 완료로 라운드 마무리 (총 ${th.round}왕복)`);
        } else {
          if (th.origin === 'pickle' && th.state === 'waiting_dots') th.round += 1;
          th.state = th.round >= this.state.maxTurns ? 'paused_limit' : 'waiting_pickle';
          const displayRound = Math.max(1, th.round);
          const tag = formatSourceTag({ source: 'dots', dotName, round: displayRound, maxTurns: this.state.maxTurns });
          if (!await this.deliver('/api/plugins/pickle/say', {
            method: 'POST',
            body: { id: th.taskId, text: `${tag}\n${replyTxt}`, by: 'dots' },
          }, th)) return;
          this.pushEvent('dot->pickle', `${th.taskId} Dots 피드백 전달 (${th.round}/${this.state.maxTurns}왕복)`);
        }
        th.updatedAt = new Date(this.nowFn()).toISOString();
      }
      return;
    }

    for (const pblk of pickles) {
      if(this.interrupted?.()) return;
      if (pblk.task && !/^P\d{1,12}$/.test(pblk.task)) {
        this.pushEvent('invalid','Pickle 작업 번호를 확인하세요.');
        continue;
      }
      const current=this.state.threads[pblk.task];
      if (['paused_manual','paused_delivery','paused_limit','paused_target'].includes(current?.state)) {
        this.pushEvent('pause',pblk.task+' 자동 중계가 정지되어 있습니다. 작업 상태를 확인하세요.');
        continue;
      }
      if (pblk.action === 'done' && pblk.task) {
        const th = this.state.threads[pblk.task];
        if (th) {
          th.state = 'finished';
          th.updatedAt = new Date(this.nowFn()).toISOString();
          if (this.state.activePickleTaskId === th.taskId) this.state.activePickleTaskId = '';
          if (pblk.prompt) {
            if (!await this.deliver('/api/plugins/pickle/say', {
              method: 'POST',
              body: { id: th.taskId, text: `[Dots 최종 정리 · ${dotName} · 출처:Dots]\n${pblk.prompt}`, by: 'dots' },
            }, th)) continue;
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
          if (!await this.deliver('/api/dots/send', {
            method: 'POST',
            body: {
              ...(dotId ? { dotId } : {}),
              includeHubSessions: false,
              message: `[Pickle 조회 결과 · ${res.item.id} · 출처:외부웹 · 상태:${res.item.status}]\n${msgs || res.item.text}${files ? `\n\n[첨부파일]\n${files}` : ''}`,
            },
          }, null)) continue;
          this.pushEvent('show', `${res.item.id} 단순 조회 전달 (왕복 미포함)`);
        }
        continue;
      }

      if (pblk.action === 'add') {
        const nowIso = new Date(this.nowFn()).toISOString();
        const tag = formatSourceTag({ source: 'dots', dotName, round: 1, maxTurns: this.state.maxTurns });
        this.save();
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
          if (!await this.deliver('/api/dots/send', {
            method: 'POST',
            body: {
              ...(dotId ? { dotId } : {}),
              includeHubSessions: false,
              message: `[Hub→Pickle 등록 완료] 작업 ID: ${th.taskId} — Pickle 응답이 도착하면 자동으로 전달합니다 (상한 ${this.state.maxTurns}왕복).`,
            },
          }, th)) continue;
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
        if (th.state === 'paused_manual' || th.state === 'paused_delivery' || th.state === 'paused_limit' || th.round >= this.state.maxTurns) {
          if (th.round >= this.state.maxTurns) th.state = 'paused_limit';
          this.pushEvent('limit', `${th.taskId} 상한(${this.state.maxTurns}왕복) 또는 일시정지로 전송 보류`);
          if (!await this.deliver('/api/dots/send', {
            method: 'POST',
            body: {
              ...(dotId ? { dotId } : {}),
              includeHubSessions: false,
              message: `[연속 왕복 상한(${this.state.maxTurns}왕복) 도달] ${th.taskId} 자동 중계가 일시정지되었습니다. Dot 정보에서 재개하거나 상한을 변경해 주세요.`,
            },
          }, th)) continue;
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
        const said = await this.deliver('/api/plugins/pickle/say', {
          method: 'POST',
          body: { id: th.taskId, text: `${tag}\n${pblk.prompt}`, by: 'dots' },
        }, th);
        if (said) this.pushEvent('dot->pickle', `${th.taskId} 후속 지시 (${th.round}/${this.state.maxTurns}왕복)`);
      }
    }
  }

  async handlePickleItem(item, wmMs) {
    const taskId = String(item?.id || '').toUpperCase();
    if (!/^P\d{1,12}$/.test(taskId)) return;
    if (item.status === 'dropped') {
      this.pendingPickleBatches.delete(taskId);
      return;
    }

    let existing = this.state.threads[taskId];
    const msgs = Array.isArray(item.messages) ? [...item.messages] : [];
    if (item.status === 'done' && !existing) return;
    if (item.status === 'done' && this.pendingPickleBatches.has(taskId)) this.pendingPickleBatches.get(taskId).final=true;
    if (!existing && DOTS_MENTION_RE.test(item.text) && item.by !== 'dots') {
      msgs.unshift({from:'me',text:item.text,at:item.createdAt});
    }
    const linkedMs = existing ? Math.max(wmMs, toMs(existing.linkedAt)) : wmMs;

    for (let idx = 0; idx < msgs.length; idx++) {
      if(this.interrupted?.()) return;
      const m = msgs[idx];
      const key = pickleMsgKey(taskId, m, idx);
      if (this.state.handledPickleMsgKeys.includes(key)) continue;

      const msgMs = toMs(m?.at);
      // Strict watermark: never replay historical messages from before relay start or thread link
      if (msgMs <= linkedMs) continue;

      this.state.handledPickleMsgKeys.push(key);
      const txt = String(m?.text || '').trim();

      // Self-echo guard: ignore messages written by this relay (even if stored as from:'me')
      if (!txt || DOTS_ECHO_RE.test(txt)) continue;
      if (item.status === 'done' && m.from !== 'pickle') continue;
      if (['paused_manual','paused_delivery','paused_limit','paused_target'].includes(existing?.state)) continue;

      // Direct user message in Pickle
      if (m?.from === 'user' || m?.from === 'me') {
        if (DOTS_MENTION_RE.test(txt)) {
          const th = this.ensureThread(taskId, { origin: 'pickle', linkedAt: m.at || new Date(this.nowFn()).toISOString() });
          existing = th;
          if (th.state === 'finished') th.round = 0;
          th.state = 'waiting_dots';
          th.updatedAt = new Date(this.nowFn()).toISOString();
          this.state.activePickleTaskId = taskId;
          const tag = formatSourceTag({ source: 'pickle', taskId, round: Math.max(1, th.round), maxTurns: this.state.maxTurns });
          if (!await this.deliver('/api/dots/send', {
            method: 'POST',
            body: {
              ...(th.dotId ? { dotId: th.dotId } : {}),
              includeHubSessions: false,
              message: `${tag}\n제목: ${item.title || taskId}\n${txt}`,
            },
          }, th)) continue;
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
      const explicitTag = DOTS_MENTION_RE.test(txt) && item.status !== 'done';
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
      const batch = this.pendingPickleBatches.get(taskId) || { title: item.title || taskId, dotId: th.dotId, texts: [], lastAtMs: 0 };
      if (item.status === 'done') batch.final = true;
      if (txt) batch.texts.push(txt);
      batch.lastAtMs = this.nowFn();
      this.pendingPickleBatches.set(taskId, batch);
    }
  }

  async flushPickleBatches() {
    const nowMs = this.nowFn();
    for (const [taskId, batch] of [...this.pendingPickleBatches.entries()]) {
      if(this.interrupted?.()) return;
      if (nowMs - batch.lastAtMs < this.debounceMs) continue;
      this.pendingPickleBatches.delete(taskId);
      const th = this.state.threads[taskId];
      if (!th || th.state.startsWith('paused_') || th.state === 'finished') continue;
      if (batch.dotId !== th.dotId) {
        th.state = 'paused_target';
        this.pushEvent('pause', taskId + ' 전달 대상 변경 · 상대 대화를 확인하세요.');
        continue;
      }
      if (th.round >= this.state.maxTurns) {
        th.state = 'paused_limit';
        continue;
      }

      // Increment round strictly once per completed Dots -> Pickle -> Dots turn
      // (only when transitioning from waiting_pickle -> waiting_dots, so multiple delayed Pickle messages don't double-count)
      if (th.state === 'waiting_pickle') {
        th.round += 1;
      }
      th.state = batch.final ? 'finished' : th.round >= this.state.maxTurns ? 'paused_limit' : 'waiting_dots';
      th.updatedAt = new Date(nowMs).toISOString();
      this.state.activePickleTaskId = th.state === 'waiting_dots' ? taskId : '';

      const combined = batch.texts.join('\n\n---\n\n');
      const tag = formatSourceTag({ source: 'pickle', taskId, round: th.round, maxTurns: this.state.maxTurns });
      const limitNote = th.state === 'paused_limit'
        ? `\n\n[안내: 연속 왕복 상한(${this.state.maxTurns}왕복)에 도달해 이 작업의 자동 중계를 일시정지했습니다.]`
        : '';

      const sent = await this.deliver('/api/dots/send', {
        method: 'POST',
        body: {
          ...(th.dotId ? { dotId: th.dotId } : {}),
          includeHubSessions: false,
          message: `${tag}\n제목: ${batch.title}\n${combined}${limitNote}`,
        },
      }, th);
      if (sent) this.pushEvent('pickle->dot', `${taskId} 응답 전달 (${th.round}/${this.state.maxTurns}왕복)`);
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
