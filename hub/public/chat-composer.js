// ---------- Chat Workspace, Transcript & Message Composer ----------
window.HUB_DIRECT_CLI = (() => {
  const PREF_KEY = 'ach.directCliPrefs.v1';
  let candCache = { at: 0, list: [] };
  let inflightCand = null;
  let optsCache = { at: 0, options: null };
  let inflightOpts = null;

  function loadPrefs() {
    try {
      const o = JSON.parse(localStorage.getItem(PREF_KEY) || '{}');
      return o && typeof o === 'object' ? o : {};
    } catch { return {}; }
  }
  function getPref(agent) {
    const ag = ['claude', 'codex', 'agy', 'gflow', 'local'].includes(agent) ? agent : 'claude';
    const all = loadPrefs();
    const def = ag === 'gflow'
      ? { account: 'auto', model: 'nano2', effort: '16:9' }
      : { account: 'auto', model: '', effort: ag === 'local' ? 'auto' : 'low' };
    return { ...def, ...(all[ag] || {}) };
  }
  function setPref(agent, patch) {
    const ag = ['claude', 'codex', 'agy', 'gflow', 'local'].includes(agent) ? agent : 'claude';
    const all = loadPrefs();
    all[ag] = { ...getPref(ag), ...(patch || {}) };
    try { localStorage.setItem(PREF_KEY, JSON.stringify(all)); } catch {}
    return all[ag];
  }
  async function getCandidates(force = false) {
    if (!force && Date.now() - candCache.at < 30_000 && candCache.list.length) return candCache.list;
    if (inflightCand) return inflightCand;
    inflightCand = api('/api/switch/candidates').then((r) => {
      candCache = { at: Date.now(), list: Array.isArray(r?.candidates) ? r.candidates : [] };
      return candCache.list;
    }).catch(() => candCache.list).finally(() => { inflightCand = null; });
    return inflightCand;
  }
  async function getCliOptions(force = false) {
    if (!force && Date.now() - optsCache.at < 60_000 && optsCache.options) return optsCache.options;
    if (inflightOpts) return inflightOpts;
    inflightOpts = api('/api/projects/cli-options').then((r) => {
      optsCache = { at: Date.now(), options: r?.options || {} };
      return optsCache.options;
    }).catch(() => optsCache.options || {}).finally(() => { inflightOpts = null; });
    return inflightOpts;
  }
  function buildAccountOptionsHTML(agent, candidates, selectedAcc) {
    const isFlow = agent === 'gflow';
    const list = (candidates || []).filter((c) => isFlow ? (c.agent === 'agy' && String(c.id || '').startsWith('agyswap:')) : c.agent === agent);
    const opts = isFlow
      ? [`<option value="auto"${selectedAcc === 'auto' ? ' selected' : ''}>현재 세션 계정 (자동)</option>`]
      : [
          `<option value="auto"${selectedAcc === 'auto' ? ' selected' : ''}>자동 추천 (여유 최대)</option>`,
          `<option value="default"${selectedAcc === 'default' ? ' selected' : ''}>기본 로그인</option>`,
        ];
    for (const c of list) {
      if (!c.id || c.id === 'default') continue;
      const pct = !isFlow && typeof c.fiveH === 'number' ? ` · 5h ${Math.max(0, 100 - Math.round(c.fiveH))}%` : '';
      const tag = !isFlow && c.limited ? ' (제한)' : (c.current || (isFlow && c.active) ? ' · 현재' : '');
      opts.push(`<option value="${esc(c.id)}"${selectedAcc === c.id ? ' selected' : ''}>${esc(c.label || c.id)}${esc(pct)}${esc(tag)}</option>`);
    }
    return opts.join('');
  }
  function buildModelOptionsHTML(agent, options, selectedModel) {
    const cliOpt = options?.[agent] || {};
    const models = Array.isArray(cliOpt.models) ? cliOpt.models : [];
    const defLbl = cliOpt.defaultModel ? `자동 기본 (${cliOpt.defaultModel})` : '자동 기본 모델';
    const opts = [`<option value=""${!selectedModel ? ' selected' : ''}>${esc(defLbl)}</option>`];
    const seen = new Set(['']);
    for (const m of models) {
      const id = String(m?.id || '').trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      opts.push(`<option value="${esc(id)}"${selectedModel === id ? ' selected' : ''}>${esc(m.label || id)}</option>`);
    }
    if (selectedModel && !seen.has(selectedModel)) {
      opts.push(`<option value="${esc(selectedModel)}" selected>${esc(selectedModel)}</option>`);
    }
    return opts.join('');
  }
  function buildEffortOptionsHTML(selectedEffort, agent, options) {
    const cliOpt = options?.[agent] || {};
    const raw = Array.isArray(cliOpt.efforts) && cliOpt.efforts.length
      ? cliOpt.efforts.filter((e) => e && typeof e.id === 'string')
      : [
          { id: 'low', label: '빠름 (low)' },
          { id: 'medium', label: '균형 (medium)' },
          { id: 'high', label: '깊게 (high)' },
        ];
    const normalized = raw.map((e) => ({
      id: e.id,
      label: e.id === '' ? 'CLI 기본' : (e.id === 'low' ? '빠름 (low)' : e.id === 'medium' ? '균형 (medium)' : e.id === 'high' ? '깊게 (high)' : (e.label || e.id)),
    }));
    const validIds = new Set(normalized.map((e) => e.id));
    const active = validIds.has(selectedEffort) ? selectedEffort : (validIds.has('low') ? 'low' : (normalized[0]?.id || ''));
    return normalized.map((e) => `<option value="${esc(e.id)}"${active === e.id ? ' selected' : ''}>${esc(e.label)}</option>`).join('');
  }
  function effortLabel(ef) {
    if (ef === 'low') return '빠름';
    if (ef === 'medium') return '균형';
    if (ef === 'high') return '깊게';
    if (ef === 'xhigh') return '최고 (xhigh)';
    if (ef === 'max') return '최대 (max)';
    return ef || '기본';
  }
  async function streamSidechat(payload, options = {}) {
    const { signal } = options;
    if (!signal) return readSidechat(payload, options);
    signal.throwIfAborted();
    let stop;
    const cancelled = new Promise((_, reject) => {
      stop = () => reject(signal.reason);
      signal.addEventListener('abort', stop, { once: true });
    });
    try { return await Promise.race([cancelled, readSidechat(payload, options)]); }
    finally { signal.removeEventListener('abort', stop); }
  }

  async function readSidechat(payload, { signal, onMeta, onDelta, resumeJobId }) {
    let jobId = resumeJobId || '', metaTimer;
    const transport = new AbortController();
    const stopFailed = () => toast('중단 요청 실패', 5000, 'danger');
    const cancelServerJob = () => {
      // Keep the initial handshake alive briefly. The server may already be starting a job.
      if (!jobId) {
        metaTimer = setTimeout(() => { transport.abort(); stopFailed(); }, 10000);
        return;
      }
      transport.abort();
      fetch('/api/transcript/sidechat/cancel', {
        method: 'POST',
        headers: { 'x-token': TOKEN, 'content-type': 'application/json' },
        body: JSON.stringify({ jobId }), keepalive: true,
      }).then(response => { if (!response.ok) stopFailed(); }, stopFailed);
    };
    if (signal) signal.addEventListener('abort', cancelServerJob, { once: true });

    let lastReply = '';
    const socketJob = () => new Promise(resolve => {
      const url = new URL('/ws/sidechat',location.href);
      url.protocol = location.protocol==='https:'?'wss:':'ws:';
      url.searchParams.set('jobId',jobId);
      let socket,timer;
      const abort=()=>finish();
      function finish(result) {
        clearTimeout(timer);
        signal?.removeEventListener('abort',abort);
        if(socket) {
          socket.onmessage=socket.onclose=socket.onerror=null;
          socket.close();
        }
        resolve(result);
      }
      try { socket=new WebSocket(hubAuthUrl(url.href)); }
      catch {return finish();}
      signal?.addEventListener('abort',abort,{once:true});
      socket.onerror=socket.onclose=abort;
      timer=setTimeout(abort,5000);
      socket.onmessage=event=>{
        clearTimeout(timer);
        let data;
        try {data=JSON.parse(event.data);} catch {return finish();}
        if(data?.jobId===jobId && ['done','error'].includes(data.status)) return finish(data);
        if(data?.offset!==lastReply.length || typeof data.delta!=='string') return finish();
        timer=setTimeout(abort,22000);
        lastReply+=data.delta;
        if(data.delta) onDelta?.(data.delta);
      };
    });
    const pollJob = async () => {
      let polls = 0;
      while (true) {
        if (signal?.aborted) throw Object.assign(new Error('요청이 중단되었습니다.'), { name: 'AbortError' });
        if (polls || !resumeJobId) await new Promise((r) => setTimeout(r, polls < 50 ? 1200 : 2000));
        polls++;
        if (signal?.aborted) throw Object.assign(new Error('요청이 중단되었습니다.'), { name: 'AbortError' });
        let st;
        try {
          const timeout = AbortSignal.timeout(15000);
          st = await api(`/api/transcript/sidechat/status?jobId=${encodeURIComponent(jobId)}`, {
            requireOk:true, signal: signal ? AbortSignal.any([signal,timeout]) : timeout,
          });
        } catch (err) {
          if (err?.name==='TimeoutError' || [502,503,504].includes(err?.status)) continue;
          if (!err?.status && /Failed to fetch|network/i.test(err?.message)) continue;
          throw err;
        }
        // Only a failed read is retryable. A completed job can itself report a network error.
        signal?.throwIfAborted();
        if (st?.jobId !== jobId) throw new Error('작업을 찾을 수 없습니다.');
        if (st.reply && st.reply.length > lastReply.length && st.reply.startsWith(lastReply)) {
          onDelta?.(st.reply.slice(lastReply.length));
          lastReply = st.reply;
        }
        if (st.status === 'done') return st;
        if (st.status !== 'running') throw Object.assign(new Error(st.error || '외부 CLI 호출 실패'), { ms: st.ms || 0, status:'error' });
      }
    };

    try {
      // A restored panel only observes a previously accepted job. Never replay its POST.
      if (resumeJobId) return await pollJob();
      const resp = await fetch('/api/transcript/sidechat', {
        method: 'POST',
        headers: { 'x-token': TOKEN, 'content-type': 'application/json' },
        body: JSON.stringify({ ...payload, stream: true, ...(window.HUB_RELAY && {transport:'socket'}) }),
        signal: transport.signal,
      });
      const ct = resp.headers.get('content-type') || '';
      if (!ct.includes('text/event-stream')) {
        const data = await resp.json().catch(() => ({ ok: false, error: `HTTP ${resp.status}` }));
        if (!resp.ok || data?.ok === false) throw new Error(data?.error || `HTTP ${resp.status}`);
        if (data.transport==='socket' && data.jobId) {
          jobId=data.jobId;
          if(signal?.aborted) {cancelServerJob();signal.throwIfAborted();}
          onMeta?.(data);
          const result=await socketJob();
          signal?.throwIfAborted();
          if(!result) return await pollJob();
          if(!result.ok) throw Object.assign(new Error(result.error || '외부 CLI 호출 실패'),{ms:result.ms || 0,status:'error'});
          return result;
        }
        return data;
      }
      const reader = resp.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      let finalRes = null;
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let sep;
        while ((sep = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, sep);
          buf = buf.slice(sep + 2);
          let ev = 'message';
          let dataStr = '';
          for (const line of block.split('\n')) {
            if (line.startsWith('event:')) ev = line.slice(6).trim();
            else if (line.startsWith('data:')) dataStr += line.slice(5).trim();
          }
          if (!dataStr) continue;
          let parsed = null;
          try { parsed = JSON.parse(dataStr); } catch { continue; }
          if (ev === 'meta') {
            if (parsed.jobId) jobId = parsed.jobId;
            if (signal?.aborted && jobId) {
              cancelServerJob();
              signal.throwIfAborted();
            }
            onMeta?.(parsed);
          } else if (ev === 'delta' && !signal?.aborted) {
            lastReply += parsed.text || '';
            onDelta?.(parsed.text || '');
          }
          else if (ev === 'done') finalRes = parsed;
          else if (ev === 'error') throw Object.assign(new Error(parsed.error || '외부 CLI 호출 실패'), { ms: parsed.ms || 0, status:'error' });
        }
      }
      if (finalRes) return finalRes;
      if (jobId && !signal?.aborted) return await pollJob();
      throw new Error('응답이 완료되기 전에 연결이 종료되었습니다.');
    } catch (err) {
      if (signal?.aborted || err?.name === 'AbortError') throw err;
      if (jobId && !err?.status && /network|fetch|aborted|terminated|closed/i.test(String(err?.message || ''))) {
        return await pollJob();
      }
      throw err;
    } finally {
      clearTimeout(metaTimer);
      if (signal) signal.removeEventListener('abort', cancelServerJob);
    }
  }
  const CALLS_KEY = 'ach.directCalls.v1';
  const activeControllers = new Map();
  const remoteCalls = new Map();
  const remoteRevs = new Map();
  const runningRemote = new Map();
  const blocking = c => c && !c.cooperation && c.jobId && c.status === 'running';
  let recentRemoteKey;
  const replySizes = new WeakMap();
  function forgetRemote(key) {
    remoteCalls.delete(key);
    remoteRevs.delete(key);
    runningRemote.delete(key);
  }
  function remoteSize(rows, key) {
    if (runningRemote.has(key) || rows.some(row => activeControllers.has(row.id))) return null;
    if (!replySizes.has(rows)) replySizes.set(rows, rows.reduce((n, row) =>
      n + (row.reply?.length || 0) + (row.question?.length || 0) + (row.referenceText?.length || 0), 0));
    return replySizes.get(rows);
  }
  function cacheRemote(key, rows) {
    if (rows.some(blocking)) runningRemote.set(key, rows);
    else runningRemote.delete(key);
    if (recentRemoteKey === key && remoteCalls.has(key)) {
      remoteCalls.set(key, rows);
      return;
    }
    recentRemoteKey = key;
    remoteCalls.delete(key);
    remoteCalls.set(key, rows);
    trimChatCache(remoteCalls, key, remoteSize, forgetRemote);
  }
  function remoteRevision(key) {
    const k = String(key);
    const revision = remoteRevs.get(k) || '';
    if (revision && recentRemoteKey !== k && remoteCalls.has(k)) cacheRemote(k, remoteCalls.get(k));
    return revision;
  }
  // Inactive feeds don't poll. Retire only snapshots that predate this overview GET.
  function observeBusy() {
    if (!runningRemote.size) return;
    const previous = [...runningRemote];
    return busy => {
      if (!Array.isArray(busy?.sessions) || !Array.isArray(busy.terms)) return;
      for (const [key, rows] of previous) {
        if (runningRemote.get(key) !== rows) continue;
        if (rows.some(c => blocking(c) && (busy.sessions.includes(c.sessionId || key) ||
            busy.terms.includes(String(c.termId || key.replace(/^term:/, '')))))) continue;
        runningRemote.delete(key);
        remoteRevs.delete(key);
      }
    };
  }
  const migratingCalls = new Set();
  let callsVersion = 0;

  // Sidebar rows share the last parsed snapshot. Recheck storage for edits in other tabs.
  let storedText, storedCalls, runningEntries;
  // On a blocked or full store, keep only the edits needed to merge a later cross-tab read.
  const unsavedCalls = new Map();
  function readStoredCalls() {
    try {
      const raw = localStorage.getItem(CALLS_KEY) || '{}';
      if (storedText !== raw) {
        const parsed = JSON.parse(raw);
        storedCalls = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
        for (const [key, edits] of unsavedCalls) {
          const saved = storedCalls[key];
          const rows = new Map((Array.isArray(saved) ? saved : []).map(c => [c.id, c]));
          for (const [id, row] of edits) {
            if (!row) rows.delete(id);
            else if (row.status !== 'running' || !rows.has(id) || rows.get(id).status === 'running') rows.set(id, row);
          }
          if (rows.size) storedCalls[key] = [...rows.values()];
          else delete storedCalls[key];
        }
        storedText = raw;
        runningEntries = null;
      }
      return storedCalls;
    } catch { return storedCalls || {}; }
  }
  // Writers replace arrays by key, never mutate the shared snapshot.
  function loadAllCalls() {
    return { ...readStoredCalls() };
  }
  function saveAllCalls(all) {
    callsVersion++;
    for (const key of Object.keys(all)) {
      if (Array.isArray(all[key]) && !all[key].length) delete all[key];
    }
    try {
      const raw = JSON.stringify(all);
      localStorage.setItem(CALLS_KEY, raw);
      storedText = raw;
      unsavedCalls.clear();
    } catch {
      const first = !unsavedCalls.size;
      for (const key of new Set([...Object.keys(storedCalls || {}), ...Object.keys(all)])) {
        const before = storedCalls?.[key], after = all[key];
        if (before === after) continue;
        const edits = unsavedCalls.get(key) || new Map();
        const old = new Map((Array.isArray(before) ? before : []).map(row => [row.id, row]));
        for (const row of after || []) {
          if (old.get(row.id) !== row) edits.set(row.id, row);
          old.delete(row.id);
        }
        for (const id of old.keys()) edits.set(id, null);
        if (edits.size) unsavedCalls.set(key, edits);
      }
      if (first && unsavedCalls.size) toast('이 탭에 임시 보관됨' + ' · ' + '저장 공간을 확인하세요.', 5000);
    }
    storedCalls = all;
    runningEntries = null;
  }
  // A transcript read may have started before the final stream event arrived.
  function keepLocalCall(entry, remote) {
    return !remote || (remote.status === 'running' &&
      (activeControllers.has(entry.id) || entry.status === 'done' || entry.confirmedError));
  }
  function listCalls(sessionKey, all = readStoredCalls()) {
    if (!sessionKey) return [];
    const key = String(sessionKey);
    const remote = remoteCalls.get(key) || [];
    const merged = new Map(remote.map(entry => [entry.id, entry]));
    const include = entry => {
      const stream = activeControllers.get(entry.id);
      if (keepLocalCall(entry, merged.get(entry.id))) merged.set(entry.id, stream?.preview ? {...entry,reply:stream.preview} : entry);
    };
    for (const entry of Array.isArray(all[key]) ? all[key] : []) include(entry);
    // The first conversation can bind while a terminal-only request is still open.
    // Use its local result only for a call explicitly present in the merged server list.
    for (const row of remote) {
      if (row.status !== 'running' || row.sessionId || !row.termId || key === `term:${row.termId}`) continue;
      const entries = all[`term:${row.termId}`];
      const item = Array.isArray(entries) && entries.find(c => c.id === row.id);
      if (item) include(item);
    }
    return [...merged.values()].sort((a, b) => a.ts - b.ts);
  }
  function setRemoteCalls(key, entries, revision, delta, termId) {
    if (!key) return;
    const termKey = termId && `term:${termId}`;
    // A session + terminal read supersedes the old terminal-only snapshot.
    if (termKey && key !== termKey && Array.isArray(entries)) forgetRemote(termKey);
    if (delta) {
      const seen = remoteRevs.get(key);
      if (!seen || revision === seen) return;
      const rows = remoteCalls.get(key);
      const patches = new Map();
      if (revision && delta.base === seen && rows && Array.isArray(delta.parts) && delta.parts.length) {
        for (const part of delta.parts) {
          if (!part?.jobId) break;
          const row = rows.find(c => c.jobId === part.jobId);
          if (!row || row.status !== 'running' || typeof part.text !== 'string' ||
              (row.reply || '').length !== part.offset || patches.has(row)) break;
          patches.set(row, { ...row, reply: (row.reply || '') + part.text });
        }
        if (patches.size === delta.parts.length) {
          cacheRemote(key, rows.map(row => patches.get(row) || row));
          remoteRevs.set(key, revision);
          return;
        }
      }
      // Never apply a suffix to the wrong snapshot. The next GET requests the full list.
      remoteRevs.delete(key);
      return false;
    }
    if (!Array.isArray(entries)) return;
    if (revision) remoteRevs.set(String(key), revision);
    const previous = new Map((remoteCalls.get(key) || []).map(entry => [entry.id, entry]));
    entries = entries.map(entry => {
      const old = previous.get(entry.id);
      if (entry.status !== 'running' || !old || old.jobId !== entry.jobId) return entry;
      return old.status !== 'running' || old.reply?.length > (entry.reply?.length || 0) ? old : entry;
    });
    const incoming = new Map(entries.map(entry => [entry.id, entry]));
    const all = loadAllCalls();
    const local = Array.isArray(all[key]) ? all[key] : [];
    const unsynced = local.filter(entry => keepLocalCall(entry, incoming.get(entry.id)));
    let changed = unsynced.length !== local.length;
    if (changed) all[key] = unsynced;
    if (termKey && termKey !== key && Array.isArray(all[termKey])) {
      const pending = all[termKey].filter(entry => {
        const row = incoming.get(entry.id);
        return row?.sessionId || String(row?.termId) !== String(termId) || keepLocalCall(entry, row);
      });
      if (pending.length !== all[termKey].length) {
        all[termKey] = pending;
        changed = true;
      }
    }
    if (changed) saveAllCalls(all);
    cacheRemote(key, entries);
    if (changed && entries.some(e => e.status !== 'running' && activeControllers.has(e.id)))
      notifyStatusChange();
    window.ChatProgress?.reviews?.(String(key),entries);
    const legacy = unsynced.filter(entry => !entry.server && ['done', 'error'].includes(entry.status));
    if (!legacy.length || migratingCalls.has(key)) return;
    migratingCalls.add(key);
    const terminal = /^term:(\d+)$/.exec(key);
    void api('/api/transcript/direct-calls', { method: 'POST', requireOk: true, body: {
      action: 'import', sessionId: terminal ? '' : key, termId: terminal?.[1] || '', entries: legacy,
    } }).then(() => {
      const migrated = new Set(legacy.map(entry => entry.id));
      const current = loadAllCalls();
      current[key] = (current[key] || []).filter(entry => !migrated.has(entry.id));
      saveAllCalls(current);
      remoteRevs.delete(key);
    }).catch(() => {}).finally(() => migratingCalls.delete(key));
  }
  function addCall(sessionKey, entry) {
    if (!sessionKey) return entry;
    const all = loadAllCalls();
    const k = String(sessionKey);
    const prev = Array.isArray(all[k]) ? all[k] : [];
    let recent = 30;
    all[k] = [...prev, entry].reverse().filter(row => row.status === 'running' || recent-- > 0).reverse();
    saveAllCalls(all);
    return entry;
  }
  function updateCall(sessionKey, id, patch) {
    if (!sessionKey || !id) return null;
    // Streaming text is transient. Only the final reply needs a storage write.
    if (Object.keys(patch).length===1 && typeof patch.reply==='string') {
      const stream=activeControllers.get(id);
      if (stream) stream.preview=patch.reply;
      return stream;
    }
    const all = loadAllCalls();
    const k = String(sessionKey);
    const arr = Array.isArray(all[k]) ? all[k] : [];
    let updated = null;
    all[k] = arr.map((c) => (c.id === id ? (updated = { ...c, ...(patch || {}) }) : c));
    if (updated) saveAllCalls(all);
    return updated;
  }
  function notifyStatusChange() {
    try { if (typeof paintActiveTermStatus === 'function') paintActiveTermStatus(); } catch {}
    const side = document.getElementById('side');
    if (side) side._lastSig = null;
    queueHubPaint();
    try { if (typeof updateDocTitle === 'function') updateDocTitle(); } catch {}
    try { window.HUB_UX?.syncFloatingDirectPill?.(); } catch {}
  }
  function hasRunning(sessionId = '', termId = '', all = readStoredCalls()) {
    const sidStr = sessionId ? String(sessionId) : '';
    const tidStr = termId ? String(termId) : '';
    const blocked = key => key && (runningRemote.has(key)
      ? listCalls(key, all).some(blocking)
      : Array.isArray(all[key]) && all[key].some(blocking));
    if (blocked(sidStr) || (tidStr && blocked(`term:${tidStr}`))) return true;
    if (!activeControllers.size || all !== storedCalls) return false;
    if (!runningEntries) {
      runningEntries = [];
      for (const [key, rows] of Object.entries(all)) {
        if (!Array.isArray(rows)) continue;
        for (const c of rows) {
          if (c?.status === 'running' && !c.cooperation) runningEntries.push([key, c]);
        }
      }
    }
    return runningEntries.some(([key, c]) => activeControllers.has(c.id) && (
      (sidStr && (key === sidStr || String(c.sessionId || '') === sidStr)) ||
      (tidStr && (key === `term:${tidStr}` || String(c.termId || '') === tidStr))
    ));
  }
  async function removeCall(sessionKey, id) {
    const ac = activeControllers.get(id);
    if (ac) { try { ac.abort(); } catch {} activeControllers.delete(id); }
    if (!sessionKey || !id) return;
    const k = String(sessionKey);
    const remote = remoteCalls.get(k) || [];
    const entry = remote.find(c => c.id === id);
    if (entry) {
      try {
        await api('/api/transcript/direct-calls', { method: 'POST', requireOk: true,
          body: { sessionId: entry.sessionId, termId: entry.termId, callId: id } });
      } catch (e) { return toast(e.message, 5000, 'danger'); }
      cacheRemote(k, (remoteCalls.get(k) || []).filter(c => c.id !== id));
    }
    const all = loadAllCalls();
    all[k] = (all[k] || []).filter((c) => c.id !== id);
    if (!all[k].length) delete all[k];
    saveAllCalls(all);
    notifyStatusChange();
  }
  function cancelCall(id) {
    const ac = activeControllers.get(id);
    if (ac) {
      try { ac.abort(); } catch {}
      activeControllers.delete(id);
      notifyStatusChange();
      return;
    }
    for (const list of remoteCalls.values()) {
      const entry = list.find(c => c.id === id && c.status === 'running');
      if (entry?.jobId) {
        void api('/api/transcript/sidechat/cancel', { method: 'POST', requireOk: true, body: { jobId: entry.jobId } })
          .catch(e => toast(e.message, 5000, 'danger'));
        return;
      }
    }
    // Clean up orphaned running entry (e.g. after a page reload)
    const all = loadAllCalls();
    let changed = false;
    for (const [k, arr] of Object.entries(all)) {
      if (!Array.isArray(arr)) continue;
      all[k] = arr.map((c) => {
        if (c && c.id === id && c.status === 'running') {
          changed = true;
          return { ...c, status: 'error', error: '요청이 중단되었습니다.', ms: Date.now() - (c.startedAt || c.ts || Date.now()) };
        }
        return c;
      });
    }
    if (changed) {
      saveAllCalls(all);
      notifyStatusChange();
    }
  }
  function callsSig(sessionKey) {
    const list = listCalls(sessionKey);
    if (!list.length) return '0';
    return `${callsVersion}:${list.map(c => {
      const length = c.status === 'running' ? 0 : c.reply?.length || 0;
      return `${c.id}:${c.status}:${c.mainReview || ''}:${length}:${c.error ? 1 : 0}`;
    }).join(',')}`;
  }
  function renderCallHTML(entry) {
    const agLabel = providerName(entry.agent);
    const when = entry.ts ? new Date(entry.ts).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }) : '';
    // Keep active row keys stable, including jobs opened in a second browser.
    const streaming = entry.status === 'running' && (entry.jobId || activeControllers.has(entry.id));
    const elapsedSec = !streaming && entry.status === 'running' ? ((Date.now() - (entry.startedAt || entry.ts || Date.now())) / 1000) : 0;
    const sec = entry.status === 'running'
      ? `${elapsedSec.toFixed(1)}초`
      : (entry.ms ? `${(entry.ms / 1000).toFixed(1)}초` : '');
    const waitHint = elapsedSec >= 60
      ? '작업이 아직 마무리되지 않았습니다. 완료될 때까지 계속 기다리는 중…'
      : `${agLabel}에게 빠르게 요청하는 중…`;
    const renderDirectBody = (raw) => {
      const text = String(raw || '');
      const mediaHtml = [];
      const tokParam = (typeof window.hubAuthUrl === 'function' && window.hubAuthUrl('/api/gflow/media?file=x') === '/api/gflow/media?file=x')
        ? '' : (typeof TOKEN === 'string' && TOKEN ? `&t=${encodeURIComponent(TOKEN)}` : '');
      const toMediaSrc = (u) => {
        const s = String(u || '').trim();
        const m1 = /^\/uploads\/gflow\/([a-z0-9._/-]+)$/i.exec(s);
        if (m1) return `/api/gflow/media?file=${encodeURIComponent(decodeURIComponent(m1[1]))}${tokParam}`;
        if (s.startsWith('/api/gflow/media?file=')) return s + (s.includes('&t=') ? '' : tokParam);
        return '';
      };
      const cleaned = text.replace(/!\[([^\]]*)\]\(([^)\s]+)\)|\[[^\]]*\]\(([^)\s]+)\)/g, (full, imgAlt, imgUrl, linkUrl) => {
        const src = toMediaSrc(imgUrl || linkUrl);
        if (!src) return full;
        const isVid = /\.(mp4|webm|mov)(?:&|$)/i.test(decodeURIComponent(src));
        if (isVid) {
          mediaHtml.push(`<video class="gflow-inline-vid" src="${esc(src)}" controls playsinline preload="metadata"></video>`);
        } else {
          mediaHtml.push(`<a class="gflow-inline-link" href="${esc(src)}" target="_blank" rel="noopener"><img class="gflow-inline-img" src="${esc(src)}" alt="${esc(imgAlt || 'gflow')}" loading="lazy"></a>`);
        }
        return '';
      });
      const mdPart = typeof md === 'function' ? md(cleaned.trim()) : `<div class="msg-body" style="white-space:pre-wrap">${esc(cleaned.trim())}</div>`;
      return `${mediaHtml.length ? `<div class="gflow-inline-media">${mediaHtml.join('')}</div>` : ''}${mdPart}`;
    };
    const stopped = entry.cancelled || (entry.status === 'error' && entry.error === '요청이 중단되었습니다.');
    const bodyContent = stopped ? '<span class="ums">작업 중단</span>' : entry.status === 'error'
      ? `<span style="color:var(--danger)">${esc(entry.error || '위임 실패')}</span>`
      : entry.status === 'running'
        ? `<div class="msg-body" style="white-space:pre-wrap" data-direct-body="${esc(entry.id)}">${!streaming && entry.reply ? esc(entry.reply) : `<span class="chat-typing-row"><span class="typing-dots" aria-hidden="true"><i></i><i></i><i></i></span><span data-direct-wait-hint="${esc(entry.id)}"${elapsedSec >= 60 ? ' data-long-wait="1"' : ''}>${esc(waitHint)}</span></span>`}</div>`
        : renderDirectBody(entry.reply || '');
    const isCompare = Boolean(entry.compareId);
    const time = sec && `<span data-direct-time="${esc(entry.id)}">${esc(sec)}</span>`;
    const metaParts = [entry.model && esc(entry.model), entry.effort && esc(effortLabel(entry.effort)), time].filter(Boolean).join(' · ');
    const accTip = entry.accountLabel ? `계정: ${entry.accountLabel}` : '';
    const reviewState = entry.mainReview==='collecting' ? '검토 의견 모으는 중' : entry.mainReview==='queued' ? '주 AI 검토 요청 접수' : entry.mainReview==='blocked' ? '주 AI 전달 보류 · 원래 세션 확인' : '';
    const reviewAction = reviewState || entry.cooperation
      ? `<span class="ums">${reviewState || '협업 결과'}</span>`
      : `<button type="button" class="btn-sm" data-direct-apply="${esc(entry.id)}" title="주 AI가 기존 요청과 대조해 판단합니다">주 AI에 검토 요청</button>`;
    const retryReview=entry.cooperation && entry.status==='error'
      ? `<button type="button" class="ghost btn-sm" data-review-retry="${esc(entry.id)}">검토만 다시 요청</button>`:'';
    const actions = entry.status === 'running'
      ? `<button type="button" class="ghost btn-sm danger" data-direct-cancel="${esc(entry.id)}">중단</button>`
      : `${entry.status === 'done' && entry.reply ? `${reviewAction}<button type="button" class="ghost btn-sm" data-direct-quote="${esc(entry.id)}">인용</button><button type="button" class="ghost btn-sm" data-direct-copy="${esc(entry.id)}">복사</button>` : ''}<button type="button" class="ghost icon-btn btn-sm" data-direct-del="${esc(entry.id)}" aria-label="닫기" title="기록에서 숨기기">${ICO.close}</button>`;
    return `<div class="msg user msg-direct-q" data-direct-id="${esc(entry.id)}">
      <div class="msg-bubble"><div class="msg-body"><span class="badge c" style="margin-right:6px">@${esc(entry.agent)}</span>${Number.isSafeInteger(entry.referenceIndex) ? window.messageQuote.html({ index: entry.referenceIndex, text: entry.referenceText || '' }, `data-reference-index="${entry.referenceIndex}"`) : ''}${esc(entry.question)}</div></div>
      <div class="msg-meta">${when ? `<span>${esc(when)}</span>` : ''}</div>
    </div>
    <div class="msg assistant msg-direct-a${entry.status === 'running' ? ' msg-live' : ''}${isCompare ? ' is-compare-card' : ''}" data-direct-id="${esc(entry.id)}">
      ${isCompare ? '' : `<div class="msg-av">${agentIcon(entry.agent)}</div>`}
      <div class="msg-col">
        <div class="msg-hd direct-card-hd"${accTip ? ` title="${esc(accTip)}"` : ''}>
          ${isCompare && !entry.cooperation && !entry.mainReview && entry.status === 'done' && entry.reply ? `<input type="checkbox" data-direct-sel="${esc(entry.id)}" data-direct-grp="${esc(entry.compareId)}" checked aria-label="${esc(`${agLabel} ${'결과 통합 적용에 포함'}`)}" title="통합 적용에 포함">` : ''}
          ${isCompare ? `<span class="direct-card-av">${agentIcon(entry.agent)}</span>` : ''}
          <span class="w-role">${entry.cooperation?'협업 검토 · ':''}${esc(agLabel)}</span>
          ${entry.status === 'running' ? '<span class="chat-working-pill"><span class="chat-working-text">실행 중</span> <span class="typing-dots" aria-hidden="true"><i></i><i></i><i></i></span></span>' : ''}
          ${metaParts ? `<span class="direct-card-meta">${metaParts}</span>` : ''}
        </div>
        <div class="msg-bubble">${bodyContent}${actions ? `<div class="direct-card-foot">${retryReview}${actions}</div>` : ''}</div>
      </div>
    </div>`;
  }
  function renderGroup(entries) {
    if (!entries[0]?.compareId) return entries.map(renderCallHTML).join('');
    const cmpId = entries[0].compareId;
    const doneCount = entries.filter((e) => e.status === 'done' && e.reply).length;
    const agentsLabel = entries.map((e) => `@${e.agent}`).join(' · ');
    const html = entries.map(entry => `<div class="direct-compare-col">${renderCallHTML(entry)}</div>`).join('');
    const qBubble = `<div class="msg user msg-direct-q"><div class="msg-bubble"><div class="msg-body"><span class="badge c" style="margin-right:6px">비교 · ${esc(agentsLabel)}</span>${esc(entries[0].question)}</div></div></div>`;
    const footBar = doneCount >= 2 && !entries.some(e=>e.cooperation || e.mainReview)
      ? `<div class="direct-compare-bar"><span class="ums" style="margin:0">주 AI가 선택한 의견을 함께 검토합니다</span><button type="button" class="btn-sm primary" data-direct-apply-group="${esc(cmpId)}">함께 검토 요청 (${doneCount}개)</button></div>`
      : '';
    return `<section class="direct-comparison" data-compare-group="${esc(cmpId)}" aria-label="모델 비교">${qBubble}<div class="direct-comparison-grid">${html}</div>${footBar}</section>`;
  }
  function renderGroups(entries, asParts = false) {
    const groups = new Map();
    for (const entry of entries) {
      const key = entry.compareId || entry.id;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(entry);
    }
    const parts = [...groups.values()].map(renderGroup);
    return asParts ? parts : parts.join('');
  }

  function extractMediaPaths(reply) {
    const out = [];
    const seen = new Set();
    const push = (p) => {
      const clean = String(p || '').trim().replace(/^<|>$/g, '');
      if (!clean || seen.has(clean)) return;
      if (/\.(?:png|jpe?g|webp|gif|svg|mp4|webm)$/i.test(clean)) {
        seen.add(clean);
        out.push(clean);
      }
    };
    const txt = String(reply || '');
    for (const m of txt.matchAll(/!\[[^\]]*\]\(([^)\n]+)\)/g)) push(m[1]);
    for (const m of txt.matchAll(/(?:[a-zA-Z]:[\\/][^\s"'`<>|)\]]+\.(?:png|jpe?g|webp|gif|svg|mp4|webm))/gi)) push(m[0]);
    return out;
  }

  function buildDirectApplyPrompt(item, { extraRequest = '' } = {}) {
    const ag = String(item?.agent || 'claude');
    const agName = typeof providerName === 'function' ? providerName(ag) : ag;
    const reply = String(item?.reply || '').trim().slice(0, 8000);
    const mediaPaths = extractMediaPaths(reply);
    const parts = [
      `[다른 AI(@${ag} · ${agName}) 결과 반영 요청]`,
      reply,
    ];
    if (mediaPaths.length) {
      parts.push(`[첨부 이미지/미디어 파일 경로]\n${mediaPaths.map((p) => `- ${p}`).join('\n')}`);
    }
    if (extraRequest) {
      parts.push(`[원래 사용자 요청]\n${extraRequest}`);
    }
    parts.push('다른 AI의 답변은 참고 자료입니다. 원래 요청과 작업 상태를 직접 대조해 타당성을 판단하세요. 사용자가 요청한 범위에서만 반영하고, 판단 근거와 검증 결과를 요약하세요.');
    return parts.filter(Boolean).join('\n\n');
  }

  function buildMultiApplyPrompt(items) {
    const list = (Array.isArray(items) ? items : []).filter((x) => x?.reply);
    if (list.length === 1) return buildDirectApplyPrompt(list[0]);
    const mediaPaths = [...new Set(list.flatMap((x) => extractMediaPaths(x.reply)))];
    const parts = [
      `[여러 AI(${list.map((x) => `@${x.agent}`).join(' · ')}) 결과 통합 반영 요청]`,
      ...list.map((x) => {
        const ag = String(x.agent || 'claude');
        const agName = typeof providerName === 'function' ? providerName(ag) : ag;
        return `[다른 AI(@${ag} · ${agName}) 결과]\n${String(x.reply).trim().slice(0, 4500)}`;
      }),
    ];
    if (mediaPaths.length) {
      parts.push(`[첨부 이미지/미디어 파일 경로]\n${mediaPaths.map((p) => `- ${p}`).join('\n')}`);
    }
    parts.push('다른 AI 의견은 참고 자료입니다. 상충하는 제안은 원래 요청과 작업 상태를 대조해 직접 판단하고, 요청 범위에서만 반영한 뒤 근거와 검증 결과를 요약하세요.');
    return parts.join('\n\n');
  }

  function updateDirectTime(body, startedAt, streamed) {
    if (document.hidden || !body?.isConnected || body.closest('[hidden]')) return;
    const elapsed = Math.max(0, Date.now() - (startedAt || Date.now())) / 1000;
    const timer = body.closest('.msg-direct-a')?.querySelector('[data-direct-time]');
    const text = `${elapsed.toFixed(1)}초`;
    if (timer && timer.textContent !== text) timer.textContent = text;
    if (!streamed && elapsed >= 60) {
      const hint = body.querySelector('[data-direct-wait-hint]');
      if (hint && !hint.dataset.longWait) {
        hint.dataset.longWait = '1';
        hint.textContent = '작업이 아직 마무리되지 않았습니다. 완료될 때까지 계속 기다리는 중…';
      }
    }
  }
  function paintDirectText(el, text, resume, agent) {
    if (!text || !el?.isConnected || el._directText === text || ChatFeed.defer(el, resume)) return;
    const previous = el._directText;
    const feed = (previous || agent) && el.closest('.chat-scroll');
    const follow = feed && ChatFeed.atEnd(feed) && !feed._editingPrompt?.();
    if (previous && el.firstChild?.nodeType === 3 && text.startsWith(previous)) {
      el.firstChild.appendData(text.slice(previous.length));
    } else {
      el.dataset.streaming = '1';
      el.textContent = text;
      if (agent && !previous) window.hubStyleFx?.handoff?.(el, agent);
    }
    el._directText = text;
    if (follow) feed.scrollTop = feed.scrollHeight;
  }
  function attachStreams(host, key) {
    const rows = remoteCalls.get(key);
    if (!activeControllers.size && !rows?.some(row => row.status === 'running')) return;
    for (const el of host.querySelectorAll('[data-direct-body]')) {
      const id = el.dataset.directBody;
      const ac = activeControllers.get(id);
      if (ac) {
        if (ac.body !== el) ac.mount?.(el);
        continue;
      }
      const row = rows?.find(c => c.id === id && c.status === 'running');
      if (!row) continue;
      updateDirectTime(el, row.startedAt || row.ts, row.reply);
      paintDirectText(el, row.reply, () => attachStreams(host, key));
    }
  }

  return {
    getPref, setPref, getCandidates, getCliOptions,
    buildAccountOptionsHTML, buildModelOptionsHTML, buildEffortOptionsHTML, effortLabel,
    streamSidechat, listCalls, setRemoteCalls, addCall, updateCall, removeCall, cancelCall, callsSig, renderGroup, renderGroups,
    remoteRevision, forgetRemote,
    hasRunning, observeBusy, notifyStatusChange, storedCallGroups: () => Object.entries(readStoredCalls()),
    runningSnapshot() {
      const all = readStoredCalls();
      return (sid, tid) => hasRunning(sid, tid, all);
    },
    attachStreams, updateDirectTime, paintDirectText,
    registerController: (id, ac) => activeControllers.set(id, ac),
    clearController: (id) => activeControllers.delete(id),
    extractMediaPaths, buildDirectApplyPrompt, buildMultiApplyPrompt,
  };
})();

function dockTopSegHTML({ openSet, isContentTab = false, hasTerm = true, hasChat = true, showFiles = true, curTab = 'dock', termTitle = '터미널 패널 열기/닫기' }) {
  const on = (id) => !isContentTab && openSet.has(id);
  return `<div class="seg bar-dock-seg" role="group" aria-label="분할 패널 토글">
    ${hasTerm ? `<button type="button" data-dock-toggle="term" aria-label="터미널" aria-pressed="${on('term')}" class="${on('term') ? 'on' : ''}" title="${esc(termTitle)}">${ICO.terminal}</button>` : ''}
    ${hasChat ? `<button type="button" data-dock-toggle="chat" aria-pressed="${on('chat')}" class="${on('chat') ? 'on' : ''}" aria-label="채팅 창" title="채팅 창 패널 열기/닫기">${ICO.chat}</button>` : ''}
    <button type="button" data-dock-toggle="code" aria-pressed="${on('code')}" class="${on('code') ? 'on' : ''}" aria-label="코드" title="코드 워크스페이스 패널 열기/닫기">${ICO.code || ICO.folder}</button>
    <button type="button" data-dock-toggle="windows" aria-pressed="${on('windows')}" class="${on('windows') ? 'on' : ''}" aria-label="창" title="연결된 창 · 브라우저 미리보기 패널 열기/닫기">${ICO.monitor}<span class="seg-cnt" data-dock-win-cnt></span></button>
  </div>
  <div class="seg bar-tab-seg" role="tablist" aria-label="전용 화면 탭">
    ${showFiles ? `<button type="button" role="tab" aria-selected="${curTab === 'files'}" data-tab="files" class="${curTab === 'files' ? 'on' : ''}" aria-label="산출물" title="이 세션의 산출물 보기 및 지정">${ICO.clip}</button>` : ''}
    <button type="button" role="tab" aria-selected="${curTab === 'floorplan'}" data-tab="floorplan" class="${curTab === 'floorplan' ? 'on' : ''}" aria-label="코드 구조" title="코드 구조(Floorplan) 및 보안·품질 점검">${ICO.layers}</button>
  </div>
  ${hasTerm && hasChat ? `<button type="button" class="ghost btn-sm bar-face-btn" data-face-toggle aria-label="터미널 / 채팅" title="터미널 / 채팅 전환 (Alt+J)">${ICO.swap || ''}</button>` : ''}`;
}

function sessionAccountItem(anchor, sid = '', termId = '') {
  const term = termId && state.terms?.find(t => String(t.id) === String(termId));
  if (!sid && !term?.claude && !term?.codex && !term?.agy) return null;
  return {
    label: '계정 · CLI 전환', icon: ICO.swap,
    onClick: () => {
      const agent = displayAgent(term, sid) || 'CLI';
      const label = (kind,name) => [structuredLabels[kind] || kind,sessionAccountAlias(name || '현재 계정')].join(' · ');
      const menu = openMoreMenu(anchor, [
        {heading:label(agent,term?.accountLabel)},
        {heading:'같은 대화 재개 · 추천 한도 확인 중…'},
        { label: '추천 계정으로 계속', icon: ICO.swap, onClick: () => switchRecommended(sid, termId, anchor) },
        { label: '계정 선택', onClick: () => openSwitch(sid, termId) },
        {divider:true},{heading:'새 세션에 맥락 전달'},
        { label: '다른 CLI로 이어하기', onClick: () => {
          const session = sid || term?.sessionId || '';
          const item = window.ACH_PREVIEW?.getActiveController()?.activeArtifact?.(session);
          return openSwitch(session, termId, { workHandoff: true, artifactPath:item?.path || '' });
        } },
      ],'account-menu');
      if (!menu) return;
      const [current,remaining] = menu.querySelectorAll('.mm-heading');
      const pct = v=>v==null?'—':Math.max(0,Math.round(100-v))+'%';
      void api(`/api/switch/candidates?id=${encodeURIComponent(sid)}&term=${encodeURIComponent(termId)}`).then(r=>{
        if (!menu.isConnected) return;
        const kind = r.sourceAgent || agent;
        const active = r.candidates?.find(c=>c.current && !c.sameAccount && c.agent===kind);
        if (active) current.textContent = label(kind,active.label);
        const best = r.candidates?.find(c=>c.best && c.usable && !c.current && c.agent===kind);
        const effect = r.fresh ? '새 대화' : r.live ? '종료 후 재개' : '같은 대화 재개';
        remaining.textContent = best ? `${effect} · 추천 잔여 5h ${pct(best.fiveH)} · 주 ${pct(best.weekly)}` : effect;
      }).catch(()=>{ remaining.textContent='계정 선택에서 한도를 확인하세요.'; });
    },
  };
}

function paintSessionTokens(tokens) {
  const button = document.querySelector('#bar [data-session-tokens]');
  if (!button || !tokens?.total) return;
  const td = tokens.today;
  const signature = [tokens.total,tokens.input,tokens.output,tokens.cacheRead,tokens.cacheWrite,tokens.cacheHitPct,tokens.short,td?.total,td?.short].join('|');
  if (!button.hidden && button._tokenSignature === signature) return;
  button._tokenSignature = signature;
  const count = n => Number(n || 0).toLocaleString('ko-KR');
  const rows = [['전체 토큰',tokens.total],['입력',tokens.input],['출력',tokens.output],['캐시 읽기',tokens.cacheRead],['캐시 쓰기',tokens.cacheWrite]];
  const todayRows = td?.total ? [['오늘 전체',td.total],['오늘 입력',td.input],['오늘 출력',td.output],['오늘 캐시 읽기',td.cacheRead],['오늘 캐시 쓰기',td.cacheWrite]] : [];
  const detail = [...rows,...todayRows].map(([label,value]) => label+' '+count(value)).join(' · ');
  button.hidden = false; button.title = detail; button.setAttribute('aria-label','세션 토큰 사용량 · '+detail);
  const mainTxt = (tokens.short || count(tokens.total)) + (td?.total ? ` · 오늘 ${td.short || count(td.total)}` : '');
  button.querySelector('b').textContent = mainTxt;
  const cache = button.querySelector('small');
  cache.hidden = !tokens.cacheRead; cache.textContent = '캐시 '+Number(tokens.cacheHitPct || 0)+'%';
  button.onclick = () => openDrawer({ title:'세션 토큰 사용량',width:380,focus:true,
    bodyHTML:rows.map(([label,value]) => `<div class="drw-kv"><span>${label}</span><b class="mono">${count(value)}</b></div>`).join('') +
      (todayRows.length ? `<hr class="drw-sep">${todayRows.map(([label,value]) => `<div class="drw-kv"><span>${label}</span><b class="mono">${count(value)}</b></div>`).join('')}` : '') +
      (tokens.cacheRead ? `<div class="drw-kv"><span>입력 캐시 적중률</span><b>${Number(tokens.cacheHitPct || 0)}%</b></div>` : '')
  });
}

function mobileSessionItems(anchor) {
  if (!matchMedia('(max-width:760px)').matches) return [];
  const head = anchor.closest('.session-head');
  const tokens = head.querySelector('[data-session-tokens]:not([hidden])');
  const share = head.querySelector('[data-session-share]');
  return [
    { heading:head.querySelector('[data-session-title]')?.textContent },
    tokens && { label:'누적 토큰 · ' + tokens.querySelector('b').textContent, onClick:()=>tokens.click() },
    share && { label:'세션 공유', onClick:()=>share.click() },
    { divider:true }
  ];
}

function setSessionBar(identity, views, actions, subagents, folders) {
  const gitDir = subagents?.cwd || folders?.primaryCwd;
  const gitTerm = state.terms?.find(t=>String(t.id)===String(subagents?.termId));
  const relayGit = window.HUB_RELAY_NATIVE && state.features?.gitTargetReview && gitTerm?.exited===null && !gitTerm.operator;
  const gitButton = (gitDir || relayGit) && !gitTerm?.remoteRun && !window.HUB_RELAY_READONLY
    ? `<button type="button" class="ghost btn-sm session-git" data-session-git-open title="Git 변경 검토 · 브랜치 · 그래프" aria-haspopup="dialog">${ICO.branch}<span>Git</span></button>` : '';
  setBar(`<div class="session-head">${identity}<button type="button" class="ghost btn-sm" data-session-tokens hidden><b></b> 토큰<small hidden></small></button><div class="session-actions">${folderBadge(folders)}<button type="button" class="ghost btn-sm" data-session-wiki aria-haspopup="dialog" hidden>${ICO.file||ICO.list||''}<span>위키</span></button>${actions}</div></div>
    <div class="session-views">${views}${gitButton}<button type="button" class="ghost btn-sm session-mobile-views" data-session-views aria-haspopup="menu" aria-expanded="false" aria-label="보기" title="보기">${ICO.layers}</button></div>`);
  const bar = $('#bar');
  const wiki = $('[data-session-wiki]', bar);
  const wikiGroup = () => {
    const {termId, sessionId} = subagents || {};
    if (!termId && !sessionId) return null;
    const term = state.terms?.find(t => termId ? String(t.id) === termId : t.sessionId === sessionId);
    return sessionGroupForEntry({kind:'term', item:{
      id:termId || term?.id, sessionId:term?.sessionId || sessionId, windowParent:term?.windowParent
    }});
  };
  wiki._syncGroup = () => {
    const group = wikiGroup();
    const label = group?.hasNote ? group.name + ' · 그룹 위키' : '';
    if (wiki.title === label) return;
    wiki.hidden = !label;
    wiki.title = label;
    wiki.setAttribute('aria-label', label);
  };
  wiki.onclick = () => {
    const group = wikiGroup();
    if (group?.hasNote) return openGroupWiki(group.id);
    wiki._syncGroup();
  };
  wiki._syncGroup();
  const git = $('[data-session-git-open]', bar);
  if (git) git.onclick = () => {
    const open = $('#view .chat-comp-host')?._openGit;
    return open ? open() : window.openSessionGit(gitDir);
  };
  const heading = $('[data-session-title]',bar);
  if (heading) heading.innerHTML = sessionTitleHTML(heading.textContent);
  const dotActionBtn = $('[data-session-dot]', bar);
  if (dotActionBtn) {
    dotActionBtn.onclick = () => {
      const termId = subagents?.termId || (state.sel?.kind === 'term' ? state.sel.id : '');
      const d = openDrawer({
        title: 'ChatGPT Dot · 현황 및 세션 전달',
        width: 480,
        focus: true,
        bodyHTML: `<div style="display:flex;flex-direction:column;gap:12px">
          <div id="sessDotInsights" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:6px;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--surface-2, var(--bg-2, transparent));font-size:12px">
            <span class="ums" style="margin:0">Dot 상태 · 자동화 불러오는 중…</span>
          </div>
          <div style="display:flex;flex-direction:column;gap:6px">
            <div class="row" style="justify-content:space-between;align-items:center">
              <span style="font-size:12px;font-weight:600;color:var(--muted)" id="sessDotName">최근 Dot 대화</span>
              <button type="button" class="ghost btn-sm" id="sessDotReload" style="min-height:22px;height:22px;padding:0 6px;font-size:11px">새로고침</button>
            </div>
            <div id="sessDotFeed" style="max-height:210px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;padding:8px;border:1px solid var(--line);border-radius:8px;background:var(--bg);font-size:12.5px">
              <div class="ums" style="margin:0">최근 대화 불러오는 중…</div>
            </div>
          </div>
          <form id="sessDotForm" style="display:flex;flex-direction:column;gap:8px">
            <textarea id="sessDotMsg" rows="3" required placeholder="Dot에게 시킬 작업이나 전달할 내용을 입력하세요…"></textarea>
            ${termId ? `<label class="row" style="gap:6px;font-size:12px;cursor:pointer"><input type="checkbox" id="sessDotHere" checked> 현재 세션(t:${esc(termId)}) 최근 내용 함께 첨부</label>` : ''}
            <div class="row" style="justify-content:space-between;gap:8px">
              <button type="button" class="ghost btn-sm" id="sessDotOpen">전체 화면 ↗</button>
              <div class="row" style="gap:6px"><button type="button" data-drw-close>닫기</button><button type="submit" class="primary">Dot에 전송</button></div>
            </div>
          </form>
        </div>`,
      });
      const insBox = $('#sessDotInsights', d);
      const feedBox = $('#sessDotFeed', d);
      const nameEl = $('#sessDotName', d);
      const unwrap = (x) => (x && typeof x === 'object' && 'body' in x ? x.body : x);
      const loadSessionDotPanel = async () => {
        try {
          const [ins, msgs] = await Promise.all([
            api('/api/dots/insights', { method: 'POST', body: {} }).catch(() => null),
            api('/api/dots/messages', { method: 'POST', body: { limit: 6 } }).catch(() => null),
          ]);
          if (!d.isConnected) return;
          if (ins?.ok) {
            const comps = unwrap(ins.computers?.data);
            const compArr = Array.isArray(comps) ? comps : (comps?.items || comps?.computers || comps?.data || []);
            const autos = unwrap(ins.automations?.data);
            const autoArr = Array.isArray(autos) ? autos : (autos?.items || autos?.automations || autos?.data || []);
            insBox.innerHTML = `
              <div><div class="ums" style="margin:0;font-size:11px">연결 PC</div><b>${Array.isArray(compArr) ? compArr.length : 0}대</b></div>
              <div><div class="ums" style="margin:0;font-size:11px">자동화</div><b>${Array.isArray(autoArr) ? autoArr.length : 0}개</b></div>`;
          } else {
            insBox.innerHTML = '<span class="ums" style="margin:0">Dot 상태 확인 불가 (Apps → ChatGPT Dots에서 로그인 확인)</span>';
          }
          if (msgs?.ok) {
            if (nameEl && msgs.name) nameEl.textContent = `${msgs.name} · 최근 대화`;
            const fmtDotMiniMd = (raw) => {
              const clipped = String(raw || '').slice(0, 320) + (String(raw || '').length > 320 ? '…' : '');
              const lines = clipped.replace(/\r\n?/g, '\n').split('\n');
              const fmtIn = (s) => {
                const toks = [];
                const stash = (h) => { toks.push(h); return `\u0000T${toks.length - 1}\u0000`; };
                let out = esc(s)
                  .replace(/`([^`\n]+)`/g, (_, c) => {
                    const tr = c.trim();
                    if (/^https?:\/\/[^\s<>"']+$/.test(tr)) {
                      return stash(`<a href="${tr}" target="_blank" rel="noopener noreferrer"><code style="padding:1px 4px;border-radius:4px;background:rgba(108,140,255,.15);font-size:11.5px">${tr}</code></a>`);
                    }
                    return stash(`<code style="padding:1px 4px;border-radius:4px;background:rgba(108,140,255,.15);font-size:11.5px">${c}</code>`);
                  })
                  .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, (_, lbl, href) =>
                    stash(`<a href="${href}" target="_blank" rel="noopener noreferrer" style="color:var(--accent);text-decoration:underline">${lbl}</a>`))
                  .replace(/(^|[^\w"'=\\/])(https?:\/\/[^\s<>"'\u0000]+)/g, (m, pre, rawUrl) => {
                    let u = rawUrl, tr = '';
                    while (/[.,;:!?)\]]$/.test(u)) { tr = u.slice(-1) + tr; u = u.slice(0, -1); }
                    return u ? `${pre}${stash(`<a href="${u}" target="_blank" rel="noopener noreferrer" style="color:var(--accent);text-decoration:underline">${u}</a>`)}${tr}` : m;
                  })
                  .replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>')
                  .replace(/(^|[\s(])\*([^*\n]+)\*(?=$|[\s).,!?:;])/g, '$1<em>$2</em>');
                return out.replace(/\u0000T(\d+)\u0000/g, (_, i) => toks[Number(i)] || '');
              };
              let out = '', inUl = false;
              for (const l of lines) {
                const lm = l.match(/^([ \t]*)[-*+]\s+(.+)$/);
                if (lm) {
                  if (!inUl) { out += '<ul style="margin:3px 0;padding-left:16px">'; inUl = true; }
                  const pad = Math.min(24, Math.floor(lm[1].replace(/\t/g, '  ').length / 2) * 10);
                  out += `<li style="margin:1px 0${pad ? `;margin-left:${pad}px` : ''}">${fmtIn(lm[2])}</li>`;
                } else {
                  if (inUl) { out += '</ul>'; inUl = false; }
                  out += l.trim() ? `<div style="white-space:pre-wrap;tab-size:4">${fmtIn(l)}</div>` : '<div style="height:4px"></div>';
                }
              }
              if (inUl) out += '</ul>';
              return out;
            };
            const list = (msgs.messages || []).slice(-6);
            feedBox.innerHTML = list.length
              ? list.map((m) => `<div style="padding:6px 8px;border-radius:7px;background:${m.from === 'user' ? 'color-mix(in srgb, var(--accent) 16%, transparent)' : 'var(--surface-2, transparent)'};border:1px solid var(--line);word-break:break-word;line-height:1.45"><div class="ums" style="margin:0 0 2px;font-size:10.5px">${m.from === 'dot' ? esc(msgs.name || 'Dot') : '나'}</div>${m.from === 'dot' ? fmtDotMiniMd(m.text) : `<div style="white-space:pre-wrap;tab-size:4">${esc(m.text.slice(0, 260))}${m.text.length > 260 ? '…' : ''}</div>`}</div>`).join('')
              : '<div class="ums" style="margin:0">최근 대화가 없습니다.</div>';
            feedBox.scrollTop = feedBox.scrollHeight;
          } else {
            feedBox.innerHTML = `<div class="ums" style="margin:0">${esc(msgs?.error || '대화 조회 실패')}</div>`;
          }
        } catch (err) {
          if (insBox.isConnected) insBox.innerHTML = `<span class="ums" style="margin:0">${esc(err.message)}</span>`;
        }
      };
      loadSessionDotPanel();
      $('#sessDotReload', d)?.addEventListener('click', loadSessionDotPanel);
      const form = $('#sessDotForm', d);
      $('#sessDotOpen', d)?.addEventListener('click', () => { d.close(); select({ kind: 'dots' }); });
      if (form) {
        form.onsubmit = async (ev) => {
          ev.preventDefault();
          const msg = $('#sessDotMsg', form).value.trim();
          const withHere = !!$('#sessDotHere', form)?.checked && !!termId;
          if (!msg) return;
          const btn = $('button[type="submit"]', form);
          btn.disabled = true;
          btn.textContent = '전송 중…';
          try {
            const r = withHere
              ? await api('/api/dots/handoff-session', { method: 'POST', requireOk: true, body: { termId, note: msg } })
              : await api('/api/dots/send', { method: 'POST', requireOk: true, body: { message: msg } });
            if (r.error) throw new Error(r.error);
            $('#sessDotMsg', form).value = '';
            btn.disabled = false;
            btn.textContent = 'Dot에 전송';
            toast(withHere ? '현재 세션 내용과 지시를 Dot에 전달했습니다' : 'Dot에 작업 지시를 전달했습니다');
            setTimeout(loadSessionDotPanel, 1500);
          } catch (err) {
            btn.disabled = false;
            btn.textContent = 'Dot에 전송';
            toast(err.message, 5000, 'danger');
          }
        };
      }
    };
  }
  const viewButton = $('[data-session-views]', bar);
  viewButton.onclick = () => {
    const action = (label, selector, root = bar) => {
      const button = $(selector, root);
      return button ? { label, onClick: () => button.click() } : null;
    };
    const subagentsButton = $('[data-ts-subagents]', bar) || $('#view [data-ts-subagents]');
    const topApp = $('#topRightAppBtn');
    const compact = matchMedia('(max-width:760px)').matches && !$('#mBrandHome').getClientRects().length;
    openMoreMenu(viewButton, [
      !$('[data-dock-toggle="code"]',bar)?.getClientRects().length && action('코드', '[data-dock-toggle="code"]'),
      action('연결된 창', '[data-dock-toggle="windows"]'),
      action('코드 구조', '[data-tab="floorplan"]'),
      action('미리보기', '[data-pv-side="preview"]', $('#view')),
      !$('[data-tab="files"]',bar)?.getClientRects().length && action('산출물', '[data-pv-side="refs"]', $('#view')),
      action('터미널 / 채팅', '[data-face-toggle]'),
      subagentsButton ? { label: subagentsButton.textContent.trim(), onClick: () => subagentsButton.click() } : null,
      { divider: true },
      ...(compact ? [
        action('새 터미널', '#mBtnNew', document),
        { label:'허브 및 사용량 상태', onClick:()=>toggleServerStatusPopover(viewButton) },
        topApp && !topApp.hidden && action(topApp.title, '#topRightAppBtn', document),
        { divider:true }
      ] : []),
      action('참조 폴더 설정', '[data-workspace-folder]'),
      $('#btnConMore', bar) ? sessionAccountItem(viewButton, subagents?.sessionId) : null,
    ]);
  };
  if (subagents) {
    const strip = $('.session-views', bar);
    mountSubagents(strip, subagents);
    // Let the dock mount its full progress panel first, before the first paint.
    queueMicrotask(() => {
      if (strip.isConnected && !$('.smart-switch', strip)) {
        mountSessionProgress(strip, subagents.sessionId, subagents.termId);
      }
    });
  }
  window.HUB_UX?.syncFloatingDirectPill?.();
  window.HUB_UX?.syncGpuChip?.();
}

function mountSessionProgress(shell, sid, termId) {
  const term = termId && state.terms?.find(t => String(t.id) === String(termId));
  if (term?.projectTask || term?.operator || term?.research) return;
  window.ChatProgress?.mount(shell, {
    ...(sid && {sessionId:sid}), ...(termId && {termId}), ...(term?.startedAt && {startedAt:term.startedAt}),
  });
}

function mountChatWorkspace(body, { sid, gen, at = -1, terms = [], composerOpts = {} }) {
  if (!body) return null;
  body.innerHTML = `<div class="chat-split">
    <div class="chat-shell">
      <div class="tool-stream-host" hidden></div>
      <div class="chat-scroll"></div>
      <div class="chat-comp-host"></div>
    </div>
    <div class="chat-pv-resizer" hidden role="separator" aria-orientation="vertical" aria-label="미리보기 크기 조절"></div>
    <aside class="chat-pv-pane" hidden aria-label="미리보기"></aside>
    <nav class="pv-rail" aria-label="우측 툴박스">
      <button type="button" class="pv-rail-btn" data-pv-side="preview" aria-pressed="false" title="미리보기 패널 열기/닫기">${ICO.eye}</button>
      <button type="button" class="pv-rail-btn" data-pv-side="refs" aria-pressed="false" aria-keyshortcuts="Alt+O" title="산출물 패널 열기/닫기 (Alt+O)">${ICO.clip}</button>
      <button type="button" class="pv-rail-btn" data-pv-side="floorplan" aria-pressed="false" title="코드 구조 패널 열기/닫기">${ICO.layers}</button>
    </nav>
  </div>`;
  const splitEl = $('.chat-split', body);
  const scrollEl = $('.chat-scroll', body);
  const compEl = $('.chat-comp-host', body);
  const pvPane = $('.chat-pv-pane', body);
  const pvResizer = $('.chat-pv-resizer', body);
  if (state.sel.kind === 'term') sid = currentSessionId() || sid;
  renderChat(sid, gen, at, terms, scrollEl);
  if (window.ACH_PREVIEW) {
    const pvCtl = window.ACH_PREVIEW.mountPreviewPane({
      rootEl: pvPane,
      splitEl,
      resizerEl: pvResizer,
      getSessionId: () => sid || composerOpts.sid || currentSessionId() || '',
      getContext: () => {
        const curSid = sid || composerOpts.sid || currentSessionId() || '';
        const selected = composerOpts.termId || composerOpts.term?.id;
        const matches = (state.terms || []).filter(t => t.exited === null &&
          (selected ? String(t.id) === String(selected) : !!curSid && t.sessionId === curSid));
        const live = matches.length === 1 ? matches[0] : null;
        const curCwd = composerOpts.cwd || live?.cwd || '';
        const project = (live && typeof projectOfTerm === 'function' && projectOfTerm(live))
          || (state.projects || []).find((p) => p.cwd && curCwd && p.cwd.toLowerCase() === curCwd.toLowerCase())
          || null;
        return { sid: curSid, termId: live?.id || '', startedAt: live?.startedAt || 0, cwd: curCwd || project?.cwd || '', project };
      },
    });
    window.ACH_PREVIEW.setActiveController(pvCtl);
    scrollEl._onChatSession = next => {
      sid = next;
      pvCtl?.resetSession();
    };
    $('.pv-rail', splitEl)?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pv-side]');
      if (btn) pvCtl?.togglePanel?.(btn.dataset.pvSide);
    });
  }
  mountSessionProgress(scrollEl.parentElement, sid, composerOpts.termId);
  mountChatComposer({ barHost: compEl, chatHost: scrollEl, sid, ...composerOpts });
  const tsHost = $('.tool-stream-host', body);
  if (tsHost && window.ACH_TOOL_STREAM) {
    const curTermId = composerOpts.termId || (state.sel.kind === 'term' ? state.sel.id : '');
    window.ACH_TOOL_STREAM.mountToolStreamBar(tsHost, {
      termId: curTermId,
      sessionId: sid || '',
      cwd: composerOpts.cwd || '',
      gen,
    });
  }
  return { scrollEl, compEl };
}
function syncBarDockButtons(openList) {
  const set = new Set(openList || []);
  $('#bar')?.querySelectorAll('[data-dock-toggle]').forEach((b) => {
    const isOn = set.has(b.dataset.dockToggle);
    b.classList.toggle('on', isOn);
    b.setAttribute('aria-pressed', String(isOn));
    b.dataset.paneName ||= b.getAttribute('aria-label');
    const compact = matchMedia('(max-width:760px)').matches;
    const action = isOn ? (compact || set.size === 1 ? '현재 보기' : '닫기') : (compact ? '보기' : '열기');
    b.title = `${b.dataset.paneName} ${action}`;
    b.setAttribute('aria-label', b.title);
  });
}


function alertBar(msg) {
  toast(msg, 5000, 'danger');
}

async function hideRecentRecord(id, button, chat = recentSession(id)) {
  const local = chat?.agent === 'local';
  const original = ['codex', 'claude', 'agy'].includes(chat?.agent) ? providerName(chat.agent) : 'CLI';
  if (!await confirmHubAction({
    title: local ? '로컬 LLM 대화 삭제' : '대화 기록 삭제',
    target: [chat?.title || '제목 없는 대화', chat?.cwd, id].filter(Boolean).join(' · '),
    detail: local ? '이 대화와 메시지 기록을 삭제합니다. 복구할 수 없습니다.' :
      `허브 목록에서 제거하고 ${original}에 저장된 원본 삭제를 시도합니다. 삭제한 원본은 복구할 수 없습니다.`,
  })) return;
  button.disabled = true;
  try {
    const r = await api('/api/recent/hide', { method: 'POST', body: { id } });
    if (r.error || !r.ok) throw new Error(r.error || '기록을 삭제할 수 없습니다.');
    if (state.sel.id === id && (state.sel.kind === 'recent' || state.sel.kind === 'structured')) {
      select(r.deletedLocal ? { kind: 'structured', agent: 'local', cwd: chat?.cwd || '', group: chat?.group || '' } : { kind: 'home' });
    }
    forgetRecentSession(id);
    toast(r.deletedLocal ? '로컬 LLM 대화 기록을 삭제했습니다.' : r.deletedCli ? '허브 및 기본 CLI 대화 기록을 삭제했습니다' : '허브 목록에서 제거했습니다. CLI 원본 삭제는 확인되지 않았습니다.');
    await refreshRecent();
  } catch (e) { toast(e.message); }
  finally { button.disabled = false; }
}

function viewTranscript() {
  const gen = viewGen;
  const sid = state.sel.id;
  const live = state.live.find((x) => x.sessionId === sid);
  const linkedTerm = state.terms.find((x) => x.exited === null && !x.linkedTerm && x.sessionId === sid) || null;
  const r = recentSession(sid) || state.sel.archivedRecord || linkedTerm || live || openingTranscripts.get(state.sel)?.record;
  const sessionAgent = displayAgent(r, sid) || state.sel.sessionAgent;
  const linkedConPid = !linkedTerm && live && !isDesktopSession(live) ? consoleOf(live.pid)?.id : null;
  const hasLivePane = !!(linkedTerm || linkedConPid);
  const cwdPath = r?.cwd || live?.cwd || '';
  const hasCwd = !!cwdPath;
  const openExternal = async (isIde) => {
    const kind = ['codex','agy','cursor'].includes(sessionAgent) ? sessionAgent : 'claude';
    const res = await api('/api/term/external', {
      method: 'POST',
      body: { kind, resume: sid, cwd: r?.cwd || live?.cwd, skipPermissions: true, ide: isIde },
    });
    if (res.error) return toast(res.error, 6000, 'danger');
    toast(isIde ? 'IDE에서 작업 폴더를 열었습니다' : '외부 Windows 콘솔 창에서 세션을 열었습니다');
    setTimeout(refreshOverview, 1200);
  };
  const resumeToDockTerm = async (openWithChat = true) => {
    const active = homeSessionTarget(sid);
    if (active && active.kind !== 'session') return select(active, 'chat');
    if (!dock) select(state.sel, 'chat');
    else if (!dock.isOpen('chat')) dock.togglePanel('chat');
    const compBar = $('.chat-comp-host', dock?.getBody('chat') || $('#view'));
    if (!compBar?._launchResume) return toast('설정을 불러오지 못했습니다.', 5000, 'danger');
    return compBar._launchResume(openWithChat);
  };

  const isContentTab = state.tab === 'files' || state.tab === 'floorplan';
  let initialPanels = window.ACH_DOCK ? window.ACH_DOCK.getDockOpen('recent') : ['chat'];
  if (state.tab === 'chat' && !initialPanels.includes('chat')) initialPanels = [...initialPanels, 'chat'];
  if (!hasLivePane) initialPanels = initialPanels.filter((p) => p !== 'term');
  if (!initialPanels.length) initialPanels = ['chat'];

  const title = esc(sessionLabel(r, sid, live?.name));
  const backLabel = state.sel.fromSearch ? '검색 결과' : '최근 대화';
  setSessionBar(`<button id="btnBackRecent" class="ghost btn-sm session-back" aria-label="${backLabel}">${ICO.chevLeft}<span>${backLabel}</span></button>
    <h2 title="더블클릭하여 명칭 변경" style="cursor:pointer"><span data-session-title title="${title}">${title}</span><small data-history-origin>${esc(providerName(sessionAgent))} · ${hasLivePane ? '연결됨' : '기록 열람 중'}</small></h2>`,
    dockTopSegHTML({
      openSet: new Set(initialPanels),
      isContentTab,
      hasTerm: true,
      hasChat: true,
      showFiles: true,
      curTab: state.tab,
      termTitle: hasLivePane ? '연결된 터미널 패널 열기/닫기' : '이 세션을 터미널로 열어 함께 보기',
    }),
    `${!live && !hasLivePane ? `<button class="primary btn-sm" id="btnResume" title="대시보드에서 이어하기">${ICO.play} 이어하기</button>` : isDesktopSession(live) ? `<button class="primary btn-sm" id="btnResume" data-fork="1" title="데스크톱 앱 대화를 여기까지 복제한 새 세션으로 이어갑니다">${ICO.play} 복제 후 이어하기</button>` : ''}
    <button id="btnRecMore" class="ghost icon-btn btn-sm" aria-label="세션 메뉴" aria-haspopup="menu" aria-expanded="false">${ICO.more}</button>`,
    { sessionId: sid, cwd: r?.cwd }, folderTarget(r || live || { sessionId: sid }));

  let dock = null;
  const doRenameSess = () => renameSessionItem({ sessionId: sid, currentTitle: sessionLabel(recentSession(sid) || r, sid, live?.name) });
  $('#bar h2')?.addEventListener('dblclick', doRenameSess);
  $('#bar').onclick = async (e) => {
    if (e.target.closest('[data-face-toggle]')) { toggleTuiGuiFace?.(); return; }
    if (e.target.closest('#btnBackRecent')) {
      if (state.sel.fromSearch) return select({ kind: 'search', restoreScroll: true });
      state.termsTab = 'recent'; return select({ kind: 'terms' });
    }
    const dt = e.target.closest('[data-dock-toggle]');
    if (dt) {
      const p = dt.dataset.dockToggle;
      if (p === 'term' && !hasLivePane) {
        return resumeToDockTerm(true);
      }
      if (isContentTab || !dock) {
        const next = new Set(initialPanels);
        next.add(p);
        window.ACH_DOCK?.saveDockOpen('recent', [...next]);
        return select(state.sel, 'dock', true);
      }
      dock.togglePanel(p);
      return;
    }
    const pvSide = e.target.closest('[data-pv-side]');
    if (pvSide) {
      const kind = pvSide.dataset.pvSide;
      if (isContentTab || !dock) {
        await select(state.sel, 'dock', true);
        setTimeout(() => window.ACH_PREVIEW?.openPanel?.(kind), 60);
        return;
      }
      window.ACH_PREVIEW?.togglePanel?.(kind);
      return;
    }
    const tb = e.target.closest('[data-tab]');
    if (tb) return select(state.sel, tb.dataset.tab, true);
    const more = e.target.closest('#btnRecMore');
    if (more) {
      e.stopPropagation();
      return openMoreMenu(more, [
        ...mobileSessionItems(more),
        sessionAccountItem(more, sid),
        { label: '현재 시점에서 분기 만들기', icon: ICO.branch, onClick: () => openBranchDialog({ sid, atIndex: null, agent: r?.agent || 'claude', cwd: cwdPath }) },
        hasCwd && !IS_REMOTE ? {
          label: '탐색기에서 폴더 열기',
          icon: ICO.folder,
          onClick: async () => {
            const res = await api('/api/fs/open-dir', { method: 'POST', body: { path: cwdPath } }).catch((er) => ({ error: er.message }));
            if (res?.error) return toast(res.error, 4000, 'danger');
            toast('탐색기에서 폴더를 열었습니다 (PC)');
          },
        } : null,
        hasCwd && !IS_REMOTE ? { label: 'IDE에서 열기', icon: ICO.external, onClick: () => openExternal(true) } : null,
        { label: '외부 창으로 열기', icon: ICO.external, onClick: () => openExternal(false) },
        { label: `세션 ID 복사 (${sid.slice(0, 8)})`, icon: ICO.copy, onClick: () => copyText(sid) },
        { divider: true },
        { label: '보관된 대화', icon: ICO.folder, onClick: () => openArchivedSessions() },
        !live && !linkedTerm && !state.sel.archivedRecord ? { label: '보관함으로 이동', icon: ICO.folder, onClick: () => archiveSessionRecord(sid) } : null,
        { label: '기록 삭제', icon: ICO.trash, tone: 'danger', onClick: () => hideRecentRecord(sid, more) },
      ]);
    }
    if (!e.target.closest('#btnResume')) return;
    return resumeToDockTerm(true);
  };
  if (state.tab === 'files') return renderArtifacts(sid, gen);
  if (state.tab === 'floorplan' && typeof renderStandaloneFloorplan === 'function') {
    return renderStandaloneFloorplan(r?.cwd || live?.cwd || '', gen, { sessionId: sid || '' });
  }

  let winCtl = null;
  let termCtl = null;
  let termMounted = false;
  let codeMounted = false;
  let chatScrollEl = null;
  const ensureTermMounted = () => {
    if (termMounted || !hasLivePane || !dock) return;
    termMounted = true;
    const body = dock.getBody('term');
    const chatHost = dock.isOpen('chat') ? chatScrollEl : null;
    if (linkedTerm) termCtl = mountManagedTermScreen(body, { t: linkedTerm, gen, chatHost });
    else if (linkedConPid) termCtl = mountConsoleScreen(body, { pid: linkedConPid, gen, s: live, chatHost });
  };
  const ensureCodeMounted = () => {
    if (codeMounted || !dock) return;
    codeMounted = true;
    window.HUB_CODE?.mount?.(dock.getBody('code'), { cwd: cwdPath || live?.codeRoot || (state.terms || []).find(t => t.sessionId === sid)?.codeRoot || '' });
  };

  dock = window.ACH_DOCK.createDockWorkspace({
    hostEl: $('#view'),
    mode: 'recent',
    openPanels: initialPanels,
    panelsMeta: {
      ...(hasLivePane ? { term: { title: '터미널', icon: ICO.terminal, onShow: ensureTermMounted } } : {}),
      chat: { title: '채팅 창', icon: ICO.chat },
      code: { title: '코드', icon: ICO.code || ICO.folder, onShow: ensureCodeMounted },
      windows: { title: '창', icon: ICO.monitor, onShow: () => winCtl?.resume(), onHide: () => winCtl?.pause() },
    },
    onOpenChange: (openList) => {
      syncBarDockButtons(openList);
      if (openList.includes('code')) ensureCodeMounted();
      termCtl?.syncChatPane(openList.includes('chat') ? chatScrollEl : null);
    },
  });

  const mounted = mountChatWorkspace(dock.getBody('chat'), {
    sid,
    gen,
    at: state.sel.at ?? -1,
    terms: termsOf(state.sel.q),
    composerOpts: {
      consolePid: linkedConPid || null,
      agent: sessionAgent || 'claude',
      cwd: r?.cwd || live?.cwd || '',
      liveDesktop: !!(live && isDesktopSession(live)),
    },
  });
  chatScrollEl = mounted?.scrollEl || null;
  if (hasLivePane && dock.isOpen('term')) ensureTermMounted();
  if (dock.isOpen('code')) ensureCodeMounted();
  winCtl = window.ACH_DOCK.mountWindowsPane({
    rootEl: dock.getBody('windows'),
    termId: linkedTerm?.id || null,
    sessionId: sid,
    consolePid: linkedConPid || null,
    cwd: cwdPath,
    gen,
    isOpen: () => !!dock?.isOpen('windows'),
    onCount: (n) => { const c = $('#bar [data-dock-win-cnt]'); if (c) c.textContent = n > 0 ? String(n) : ''; },
  });
}

const chatLaunchPrefs = new Map();
const historyLaunches = new Set();

const CHAT_RECOVERY_KEY = 'ach-chat-send-recovery-v1' + hubRelayPrefix;
const chatSendRecovery = (() => {
  const map = new Map();
  try {
    const raw = JSON.parse(sessionStorage.getItem(CHAT_RECOVERY_KEY) || '[]');
    if (Array.isArray(raw)) {
      for (const [k, v] of raw) {
        if (typeof k === 'string' && v && typeof v === 'object' && v.error) {
          map.set(k, { ...v, sending: false });
        }
      }
    }
  } catch {}
  const persist = () => {
    try {
      const saved = [...map.entries()]
        .filter(([, v]) => v && v.error)
        .slice(-20)
        .map(([k, v]) => [k, { ...v, sending: false }]);
      sessionStorage.setItem(CHAT_RECOVERY_KEY, JSON.stringify(saved));
    } catch {}
  };
  const origSet = map.set.bind(map);
  const origDel = map.delete.bind(map);
  // Only failed sends are persisted. Normal sends must not rewrite other sessions' drafts.
  map.set = (k, v) => {
    const save = v.error || map.get(k)?.error;
    origSet(k, v);
    if (save) persist();
    return map;
  };
  map.delete = k => {
    const saved = map.get(k)?.error;
    const removed = origDel(k);
    if (saved) persist();
    return removed;
  };
  return map;
})();
let pendingReviewDraft;

function stageReviewInChat(text, attachment, target = null, { navigate = false } = {}) {
  if (target?.startedAt && !artifactTermFor(target)) return false;
  const active = state.sel;
  const matches = !target || (active.kind === target.kind && String(active.id) === String(target.id));
  const sel = navigate && !matches ? { kind: target.kind, id: target.id } : active;
  if (matches && sel.kind==='structured' && text && !attachment?.length) {
    const form=$('form[data-review-chat]', $('#view'));
    return form?.dataset.reviewChat===String(sel.id) && form._stageReview(text);
  }
  if (!['term', 'recent', 'console'].includes(sel.kind)) return false;
  if (target && (sel.kind !== target.kind || String(sel.id) !== String(target.id))) return false;
  const activeComposer = sel.kind === active.kind && String(sel.id) === String(active.id) ? $('.chat-comp-host', $('#view')) : null;
  if (activeComposer?.getClientRects().length && activeComposer._stageChatDraft) {
    activeComposer._stageChatDraft(text, attachment);
    return true;
  }
  pendingReviewDraft = { kind: sel.kind, id: String(sel.id), text, attachment, target };
  window.ACH_DOCK?.saveDockOpen(sel.kind === 'recent' ? 'recent' : 'term', ['chat']);
  select({ ...sel }, 'chat');
  return true;
}

async function sendAreaReviewInChat(text, target) {
  const { kind, id } = state.sel;
  const composer = $('.chat-comp-host', $('#view'));
  if (!target || target.kind !== kind || String(target.id) !== String(id) || !composer?._sendAreaReview) {
    throw Object.assign(new Error('산출물을 연결할 세션을 열어 주세요.'), { delivery: 'not-sent' });
  }
  if (target.kind === 'recent' && artifactReviewTarget(target) !== target) throw artifactTargetChanged();
  const result = await composer._sendAreaReview(text);
  if (!result?.ok && !result?.queued && !result?.id) throw Object.assign(new Error('터미널 입력을 확인하지 못했습니다.'),{delivery:'not-sent'});
  return result;
}

// Active /before · /after pipelines & deferred messages per session/term key
const chatPipelineLocks = new Map();
const chatPipelineQueues = new Map();

function pipelineKey(id, startedAt, sid) {
  if (!id) return sid;
  return 'term:'+id+(startedAt?'@'+startedAt:'')+(sid?'/'+sid:'');
}

function formatPipelineAgents(targets) {
  const arr = Array.isArray(targets) ? targets : String(targets || '').split(',').map((s) => s.trim()).filter(Boolean);
  return arr.length ? arr.map((a) => `@${a.replace(/^@/, '')}`).join(' · ') : '@AI';
}

function resolveActivePipelineLock({ sid = '', termId = '', term = null } = {}) {
  const keys = [pipelineKey(termId,term?.startedAt,sid), pipelineKey(termId,term?.startedAt), sid].filter(Boolean);
  for (const key of keys) {
    const local = chatPipelineLocks.get(key);
    if (!local || (local.boundSession && local.boundSession !== sid)) continue;
    if (sid && !local.boundSession) local.boundSession = sid;
    if (local.kind === 'before-session') {
      const st = term ? termStateOf(term) : '';
      const stillWorking = st === 'busy' || Boolean(term?.needsInput);
      if (stillWorking) local.seenBusy = true;
      const done = (local.seenBusy && !stillWorking) || (!local.seenBusy && (Date.now() - local.startedAt > 12000));
      if (done) {
        chatPipelineLocks.delete(key);
        continue;
      }
      return {
        source: 'local',
        key,
        kind: 'before-session',
        status: 'running',
        label: `사전 검토(${formatPipelineAgents(local.targets)}) 반영 · 본 작업 완료 대기 중`,
        targets: local.targets,
      };
    }
    const label = local.kind === 'after-submitting'
      ? `후행 검토(${formatPipelineAgents(local.targets)}) 예약 중…`
      : `사전 검토 진행 중 (${formatPipelineAgents(local.targets)}) · 입력 시 완료 후 자동 전송됩니다`;
    return {
      source: 'local',
      key,
      kind: local.kind,
      status: 'running',
      label,
      targets: local.targets,
      callIds: local.callIds || [],
    };
  }
  const serverMap = window.__hubActivePipelines;
  if (serverMap instanceof Map && serverMap.size) {
    for (const p of serverMap.values()) {
      if (!p || !['pending', 'waiting-turn', 'waiting_session', 'running'].includes(p.status)) continue;
      const matchTerm = termId && p.termId && String(p.termId) === String(termId);
      const matchSid = sid && p.sessionId && String(p.sessionId) === String(sid);
      if (p.termId ? !matchTerm : !matchSid) continue;
      if (sid && p.sessionId && !matchSid) continue;
      if (p.expectedStartedAt != null && p.expectedStartedAt !== term?.startedAt) continue;
      const who = formatPipelineAgents(p.agent);
      const label = p.status === 'running'
        ? `후행 검토 진행 중 (${who}) · 입력 시 완료 후 자동 전송됩니다`
        : `본 작업 완료 대기 중 · 완료 후 ${who} 자동 검토 (입력 시 완료 후 자동 전송)`;
      return {
        source: 'server',
        id: p.id,
        kind: p.kind || 'after',
        status: p.status,
        label,
        targets: String(p.agent || '').split(',').filter(Boolean),
      };
    }
  }
  return null;
}

function parseChatDirectRequest(text, currentAgent) {
  const configured = Array.isArray(window.__hubDelegationConfig?.allowedAgents)
    ? window.__hubDelegationConfig.allowedAgents.filter((a) => ['claude', 'codex', 'agy'].includes(a))
    : [];
  const selectedTargets = configured.length ? configured : ['claude', 'codex'];

  // Parse composable leading /before, /after, and CLI mode tokens (/plan, /goal, /boost, etc.) in ANY order
  let rest = String(text || '').trimStart();
  let beforeTargets = null;
  let afterTargets = null, explicitAfter = '';
  const cliModes = [];
  let sawPipeline = false;
  let invalidMix = false;
  for (let i = 0; i < 6; i++) {
    const bm = /^\/(?:before|선행)(?:\s+@(claude|codex|agy|gflow))?(?=\s|$)/i.exec(rest);
    if (bm && !beforeTargets) {
      sawPipeline = true;
      beforeTargets = bm[1] ? [bm[1].toLowerCase()] : selectedTargets;
      rest = rest.slice(bm[0].length).trimStart();
      continue;
    }
    const am = /^\/(?:after|후행)(?:\s+@(claude|codex|agy|gflow|api))?(?=\s|$)/i.exec(rest);
    if (am && !afterTargets) {
      sawPipeline = true;
      explicitAfter = am[1]?.toLowerCase() || '';
      afterTargets = explicitAfter === 'api' ? [] : explicitAfter ? [explicitAfter] : selectedTargets;
      rest = rest.slice(am[0].length).trimStart();
      continue;
    }
    const cm = /^\/([\p{L}\p{N}_.:-]+)(?=\s|$)/u.exec(rest);
    if (cm) {
      const tok = `/${cm[1]}`;
      const canCompose = typeof isComposableSlash === 'function' ? isComposableSlash(tok) : false;
      if (canCompose) {
        cliModes.push(tok);
        rest = rest.slice(cm[0].length).trimStart();
        continue;
      }
      // Single-only command followed by /before or /after (pasted invalid mix)
      if (/\/(?:before|after|선행|후행)(?:\s|$)/i.test(rest.slice(cm[0].length))) {
        invalidMix = true;
      }
    }
    break;
  }
  if (invalidMix) {
    return { invalid: true, hint: '단독 명령어와 /before · /after는 함께 사용할 수 없습니다.' };
  }
  if (sawPipeline) {
    if (!rest.trim()) {
      return {
        invalid: true,
        hint: beforeTargets && afterTargets
          ? '형식: /before /after [@ai] 작업 내용'
          : beforeTargets
            ? '형식: /before [@ai] 먼저 검토받고 작업할 내용'
            : '형식: /after [@ai] 작업 후 검토할 내용',
      };
    }
    const cleanQ = rest.trim();
    const sessionQ = cliModes.length ? `${cliModes.join(' ')} ${cleanQ}` : cleanQ;
    if (beforeTargets && afterTargets) {
      return {
        pipeline: 'before-after',
        targets: beforeTargets,
        afterTargets,
        explicitAfter,
        cliModes,
        question: cleanQ,
        sessionQuestion: sessionQ,
        compare: beforeTargets.length > 1,
      };
    }
    if (beforeTargets) {
      return { pipeline: 'before', targets: beforeTargets, cliModes, question: cleanQ, sessionQuestion: sessionQ, compare: beforeTargets.length > 1 };
    }
    return { pipeline: 'after', targets: afterTargets, explicitAfter, cliModes, question: cleanQ, sessionQuestion: sessionQ, compare: afterTargets.length > 1 };
  }

  const normText = /^\/(?:compare|비교)(?:\s|$)/i.test(text) ? text.replace(/^\/(?:compare|비교)/i, '@compare') : text;
  const explicit = /^@compare\s+@(claude|codex|agy)\s+@(claude|codex|agy)\s+([\s\S]+)$/i.exec(normText);
  const pair = !explicit && /^@(claude|codex|agy)\s+@(claude|codex|agy)\s+([\s\S]+)$/i.exec(normText);
  const compare = /^@compare(?:\s|$)/i.test(normText);
  if (explicit || pair) {
    const [, first, second, question] = explicit || pair;
    const targets = [first.toLowerCase(), second.toLowerCase()];
    return targets[0] !== targets[1] ? { targets, question: question.trim(), compare: true } : compare ? { invalid: true } : null;
  }
  if (compare) {
    const question = normText.slice('@compare'.length).trim();
    if (!question || /^@(claude|codex|agy)(?:\s|$)/i.test(question)) return { invalid: true };
    if (Array.isArray(window.__hubDelegationConfig?.allowedAgents) && configured.length < 2) {
      return { invalid: true, hint: '설정에서 비교할 AI(Claude·Codex·Antigravity)를 2개 이상 체크하거나 /compare @ai1 @ai2 로 지정하세요.' };
    }
    const targets = selectedTargets.length >= 2
      ? selectedTargets
      : ['claude', 'codex', 'agy'].filter(agent => agent !== String(currentAgent || '').toLowerCase()).slice(0, 2);
    return { targets, question, compare: true };
  }
  const mention = /^@(claude|codex|agy|gflow|local)\s+([\s\S]+)$/i.exec(normText);
  return mention ? { targets: [mention[1].toLowerCase()], question: mention[2].trim(), compare: false } : null;
}

function mountChatComposer({ barHost, chatHost = null, sid = null, termId = null, consolePid = null, consoleLink = null, agent = 'claude', cwd = '', liveDesktop = false, compact = false }) {
  if (!barHost) return;
  if (window.HUB_RELAY_READONLY) {
    const note=document.createElement('div');
    note.className='chat-reply-bar compact';
    note.setAttribute('role','status');
    note.dataset.readOnlyChat='1';
    note.textContent='읽기 전용 · 이 기기에서는 대화만 볼 수 있습니다.';
    barHost.replaceChildren(note);
    return;
  }
  let activeTermId = termId ? String(termId) : null;
  const activeConsolePid = consolePid ? Number(consolePid) : null;
  const consoleTarget = activeConsolePid && (consoleLink?.address || consoleAddress(activeConsolePid, sid));
  const baseAgent = ['codex','agy','cursor'].includes(agent) ? agent : 'claude';
  let prefKey = sid || (activeTermId ? `term:${activeTermId}` : '');
  const recoveryKey = activeTermId ? `term:${activeTermId}` : prefKey || `console:${activeConsolePid}`;

  // A history view stays on the selected conversation when the CLI reuses its PTY.
  const historySid = state.sel.kind === 'recent' && sid;
  const sameConversation = term => !historySid || !term.sessionId || term.sessionId===historySid;
  const findLiveTerm = () => {
    if (consoleLink) return null;
    if (activeTermId) {
      const byId = state.terms.find((x) => String(x.id) === activeTermId && x.exited === null);
      if (byId && sameConversation(byId)) return byId;
    }
    if (sid) return state.terms.find((x) => x.exited === null && !x.linkedTerm && x.sessionId === sid) || null;
    return null;
  };

  const ltInit = findLiveTerm();
  const savedPref = prefKey ? chatLaunchPrefs.get(prefKey) : null;
  const initAgent = ltInit?.agent || savedPref?.agent || baseAgent;
  const savedCliDef = (!ltInit && typeof readSavedCliDefaults === 'function')
    ? readSavedCliDefaults(initAgent)
    : { account: '', model: '', effort: '' };
  const expectedAccount = savedPref?.agent === initAgent ? savedPref.account : savedCliDef.account;
  const verifyAccount = !!(sid && state.sel.kind === 'recent' && !ltInit && !activeConsolePid && initAgent !== 'local'
    && expectedAccount && !expectedAccount.startsWith('__cli__:'));
  const initModel = ltInit ? (ltInit.model || '') : (savedPref ? (savedPref.model ?? '') : (savedCliDef.model || ''));
  const initEffort = ltInit ? (ltInit.effort || '') : (savedPref ? (savedPref.effort ?? '') : (savedCliDef.effort || ''));

  barHost.innerHTML = `<div class="chat-reply-bar${compact ? ' compact' : ''}">
    <div class="chat-conn-bar">
      <span class="chat-conn-pill" data-chat-conn></span>
      <div class="chat-smart-bar" data-chat-smart-chips hidden></div>
      <select data-cooperate hidden aria-label="다음 메시지 협업" title="다음 메시지를 동료 AI가 검토한 뒤 주 AI가 결과를 받아 판단합니다.">
        <option value="">협업 끔</option><option value="auto">자동 1명</option><option value="parallel">병렬 2명</option>
        <option value="claude">Claude 검토</option><option value="codex">Codex 검토</option><option value="agy">AGY 검토</option>
      </select>
      <button type="button" class="ghost btn-sm" data-chat-tools aria-label="대화 도구" title="대화 도구" aria-haspopup="menu" aria-expanded="false">${ICO.more}<span>대화 도구</span></button>
      <button type="button" class="ghost btn-sm chat-me-toggle" data-chat-settings aria-expanded="false" title="다음 전송 설정" aria-label="실행 설정">${ICO.settings}<span>실행 설정</span></button>
    </div>
    <div class="chat-me-bar" data-chat-me hidden>
      <span data-chat-saved></span>
      <label class="chat-me-field chat-me-account"><span>계정 · CLI</span><select data-chat-acc title="사용할 계정 · CLI 선택" aria-label="계정 및 CLI">
        ${verifyAccount ? `<option value="" data-agent="${esc(initAgent)}" selected disabled>저장 계정 확인 중…</option>` : ''}
        <option value="__cli__:${esc(initAgent)}" data-agent="${esc(initAgent)}">${esc(providerName(initAgent))} (기본)</option>
      </select></label>
      <label class="chat-me-field" data-local-choice hidden><span>서버</span><select data-chat-local-server aria-label="로컬 LLM 서버"></select></label>
      <label class="chat-me-field chat-me-model" data-local-choice hidden><span>모델</span><select data-chat-local-model aria-label="모델"></select></label>
      <label class="chat-me-field" data-local-choice hidden><span>추론 성능</span><select data-chat-local-effort aria-label="추론 성능"></select></label>
      <label class="chat-me-field chat-me-model"><span>모델</span><select data-chat-model-pick title="선택한 계정 CLI에 맞는 모델" aria-label="모델"></select></label>
      <input data-chat-model maxlength="120" placeholder="모델 ID 직접 입력" style="display:none" aria-label="모델 ID 직접 입력">
      <label class="chat-me-field"><span>추론 성능</span><select data-chat-effort title="선택한 계정 CLI에 맞는 추론 성능" aria-label="추론 성능"></select></label>
      <label class="chat-me-field chat-me-fast" data-chat-fast-wrap hidden><input type="checkbox" data-chat-fast aria-label="Codex Fast 모드"><span>Fast</span></label>
      <span data-local-choice-status role="status" hidden></span>
      <div class="chat-settings-actions">
        <button type="button" class="btn-sm ghost" data-chat-cancel>취소</button>
        <button type="button" class="btn-sm primary" data-chat-apply hidden>변경 적용</button>
      </div>
    </div>
    <div class="att-strip" data-chat-atts hidden></div>
    <div class="chat-quote-bar" data-chat-send-error hidden>
      <span role="status" data-chat-send-note></span>
      <div class="chat-send-error-actions">
        <button type="button" class="btn-sm" data-chat-check-draft hidden>터미널 확인</button>
        <button type="button" class="btn-sm" data-chat-retry>다시 전송</button>
        <button type="button" class="ghost btn-sm" data-chat-dismiss>닫기</button>
      </div>
    </div>
    <div class="chat-quote-bar" data-chat-quote hidden>
      <button type="button" class="ghost btn-sm chat-quote-lbl" data-chat-quote-txt></button>
      <button type="button" class="ghost icon-btn btn-sm" data-chat-quote-clear aria-label="참조 해제" title="참조 해제">${ICO.close}</button>
    </div>
    <div class="chat-me-bar chat-direct-bar" data-direct-cli-bar hidden>
      <span class="badge c" data-direct-badge>@CLI</span>
      <label class="row ums" data-main-review-label hidden title="결과를 원래 세션에 모아 주 AI가 한 번 더 검토합니다. 추가 사용량이 발생합니다."><input type="checkbox" data-main-review checked>주 AI 검토</label>
      <label class="chat-me-field chat-me-account"><span>호출 계정</span><select data-direct-acc aria-label="외부 CLI 호출 계정"></select></label>
      <label class="chat-me-field chat-me-model"><span>모델</span><select data-direct-model aria-label="외부 CLI 모델"></select></label>
      <label class="chat-me-field"><span>추론력</span><select data-direct-effort aria-label="외부 CLI 추론 속도"></select></label>
    </div>
    <div class="chat-smart-bar" data-chat-paste-hint hidden></div>
    <div class="chat-queue-host" data-chat-queue-host hidden></div>
    <div role="status">
      <div class="chat-smart-bar chat-command-status" data-chat-command-status hidden>
        <small class="muted">적용 명령</small><span data-chat-command-badges></span>
      </div>
      <button type="button" hidden class="ghost btn-sm" data-delivery-mode title="전달 방식 해제"></button>
    </div>
    <div class="chat-quote-bar chat-pipeline-lock" data-chat-pipeline-lock hidden>
      <span style="display:flex;align-items:center;gap:7px;min-width:0;flex:1">
        <span class="dot busy" style="width:7px;height:7px;flex:none"></span>
        <span class="chat-quote-lbl" data-chat-pipeline-txt role="status"></span>
      </span>
      <button type="button" class="ghost btn-sm" data-chat-pipeline-cancel>중단</button>
    </div>
    <div class="chat-queue-host" data-chat-pipeline-queue hidden></div>

    <div class="ums" data-chat-mic-status role="status" hidden style="padding:2px 8px;font-size:11.5px"></div>
    <div class="chat-reply-in">
      <label class="ghost icon-btn btn-sm filebtn" title="파일 · 폴더 · 이미지 첨부 (드래그&드롭 / 붙여넣기)">${ICO.clip}<input type="file" class="fpick sr-only" aria-label="파일 첨부" multiple></label>
      <textarea rows="1" data-chat-prompt aria-label="대화 프롬프트" placeholder="메시지 입력"></textarea>
      <button type="button" class="ghost icon-btn btn-sm" data-chat-mic hidden aria-label="음성 입력 시작" aria-pressed="false" title="음성 입력 (STT)">${ICO.mic}</button>
      <button type="button" class="primary chat-send-btn" aria-label="대화 전송" title="대화 전송 (Enter)">${ICO.send || '✈'}</button>
    </div>
  </div>`;

  const connBarEl = $('.chat-conn-bar', barHost);
  const jump = chatHost?.querySelector('.chat-bottom-float');
  if (jump) connBarEl.prepend(jump);
  const connEl = $('[data-chat-conn]', barHost);
  let slash;
  barHost._attachPending = key => {
    if (key!==recoveryKey) return;
    attachChatOutbox(key,chatHost);
    if (chatSendRecovery.get(key)?.error) showSendError();
  };
  attachChatOutbox(recoveryKey, chatHost);
  const syncQueue = mountChatQueue($('[data-chat-queue-host]', barHost), chatHost);
  const smartChipsEl = $('[data-chat-smart-chips]', barHost);
  const pasteHintEl = $('[data-chat-paste-hint]', barHost);
  const accSel = $('[data-chat-acc]', barHost);
  const applyBtn = $('[data-chat-apply]', barHost);
  const localServer = $('[data-chat-local-server]', barHost);
  const localModel = $('[data-chat-local-model]', barHost);
  const localEffort = $('[data-chat-local-effort]', barHost);
  const localStatus = $('[data-local-choice-status]', barHost);
  let localServers = [], localRequest = 0;
  // UI listeners and read-only lookups. Sends and streams have their own controllers.
  const uiLifetime = new AbortController();
  barHost._disposeComposerUI = () => uiLifetime.abort();
  const repIn = $('textarea', barHost);
  (() => {
    const micBtn = $('[data-chat-mic]', barHost);
    const micStatus = $('[data-chat-mic-status]', barHost);
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!micBtn || !micStatus || !SR) return;
    micBtn.hidden = false;
    let rec = null;
    let listening = false;
    const resetUi = () => {
      listening = false;
      rec = null;
      micBtn.setAttribute('aria-pressed', 'false');
      micBtn.setAttribute('aria-label', '음성 입력 시작');
      micBtn.classList.remove('primary');
      micBtn.classList.add('ghost');
      micStatus.hidden = true;
      micStatus.textContent = '';
    };
    const onEsc = (e) => { if (e.key === 'Escape' && listening && rec) { try { rec.abort(); } catch {} } };
    document.addEventListener('keydown', onEsc, { signal: uiLifetime.signal });
    const stopIfDetached = () => {
      if (!barHost.isConnected) {
        document.removeEventListener('keydown', onEsc);
        if (rec) try { rec.abort(); } catch {}
        return true;
      }
      return false;
    };
    micBtn.addEventListener('click', () => {
      if (stopIfDetached()) return;
      if (listening && rec) {
        try { rec.stop(); } catch {}
        return;
      }
      try {
        rec = new SR();
        rec.lang = typeof uiLocale === 'function' ? uiLocale() : 'ko-KR';
        rec.interimResults = true;
        rec.continuous = false;
        rec.onstart = () => {
          listening = true;
          micBtn.setAttribute('aria-pressed', 'true');
          micBtn.setAttribute('aria-label', '음성 입력 중지');
          window.hubMotion?.icon?.(micBtn,'mic');
          micBtn.classList.remove('ghost');
          micBtn.classList.add('primary');
          micStatus.hidden = false;
          micStatus.textContent = '듣는 중 · 마이크를 누르면 중지, Esc로 취소';
        };
        rec.onresult = (ev) => {
          if (stopIfDetached()) return;
          let interim = '';
          let finalTxt = '';
          for (let i = ev.resultIndex; i < ev.results.length; i++) {
            const chunk = ev.results[i]?.[0]?.transcript || '';
            if (ev.results[i].isFinal) finalTxt += chunk;
            else interim += chunk;
          }
          if (interim) {
            micStatus.hidden = false;
            micStatus.textContent = `인식 중: ${interim}`;
          }
          if (finalTxt.trim()) {
            const cur = repIn.value;
            const sep = cur && !/\s$/.test(cur) ? ' ' : '';
            const pos = typeof repIn.selectionStart === 'number' ? repIn.selectionStart : cur.length;
            const end = typeof repIn.selectionEnd === 'number' ? repIn.selectionEnd : pos;
            const before = cur.slice(0, pos);
            const after = cur.slice(end);
            const insertSep = before && !/\s$/.test(before) ? ' ' : '';
            const insert = insertSep + finalTxt.trim();
            repIn.value = pos === cur.length && end === cur.length ? cur + sep + finalTxt.trim() : before + insert + after;
            const nextPos = (before + insert).length;
            try { repIn.setSelectionRange(nextPos, nextPos); } catch {}
            repIn.dispatchEvent(new Event('input', { bubbles: true }));
            repIn.focus();
          }
        };
        rec.onerror = (ev) => {
          const code = ev?.error || '';
          if (code === 'not-allowed' || code === 'service-not-allowed') toast('마이크 권한이 필요합니다.', 4000, 'danger');
          else if (code === 'audio-capture') toast('사용 가능한 마이크를 찾을 수 없습니다.', 4000, 'danger');
          resetUi();
        };
        rec.onend = () => resetUi();
        rec.start();
      } catch (err) {
        resetUi();
        toast(err?.message || '음성 입력을 시작할 수 없습니다.', 3500, 'danger');
      }
    });
  })();

  if (chatHost) {
    let composing = false;
    repIn.addEventListener('compositionstart', () => { composing = true; });
    repIn.addEventListener('compositionend', () => {
      composing = false;
      chatHost._resumeTranscript?.();
    });
    chatHost._editingPrompt = () => composing || (document.activeElement === repIn && !!repIn.value);
    repIn.addEventListener('input', () => { if (!repIn.value) chatHost._resumeTranscript?.(); });
    repIn.addEventListener('blur', () => chatHost._resumeTranscript?.());
  }
  let commandDraft = [];
  const requestDraft = () => commandDraft.length ? `${commandDraft.map(({ label }) => label).join(' ')} ${repIn.value}` : repIn.value;
  const clearRequestDraft = () => {
    commandDraft = [];
    ChatFeed.clearSent(repIn, chatHost);
    clearTimeout(draftSaveTimer);
    draftSaveTimer = null;
    if (repHist?.clearDraft?.() !== false) window.HUB_UX?.drafts?.clear?.(draftKey, lastSidebarDraft);
    lastSidebarDraft = '';
  };
  const repBtn = $('.chat-reply-in button.primary', barHost);
  const pipelineLockBar = $('[data-chat-pipeline-lock]', barHost);
  const pipelineLockTxt = $('[data-chat-pipeline-txt]', barHost);
  const pipelineLockCancel = $('[data-chat-pipeline-cancel]', barHost);
  const pipelineQueueHost = $('[data-chat-pipeline-queue]', barHost);
  const getPipelineQueueKey = () => {
    const lt = findLiveTerm();
    const curTid = lt?.id ? String(lt.id) : activeTermId;
    const curS = resolveTermSessionId(lt) || sid || '';
    return pipelineKey(curTid, lt?.startedAt, curS) || recoveryKey;
  };
  const getPipelineQueue = (create=false) => {
    const k = getPipelineQueueKey();
    const list = chatPipelineQueues.get(k) || [];
    if (create) chatPipelineQueues.set(k, list);
    else if (!list.length) chatPipelineQueues.delete(k);
    return list;
  };
  const getActivePipelineLock = () => {
    const lt = findLiveTerm();
    const curTid = lt?.id ? String(lt.id) : activeTermId;
    const curS = resolveTermSessionId(lt) || sid || '';
    return resolveActivePipelineLock({ sid: curS, termId: curTid, term: lt });
  };
  let wasPipelineLocked = false;
  let flushingPipelineQueue = false;
  let suppressAutoFlush = false;
  const renderPipelineQueue = (locked = Boolean(getActivePipelineLock())) => {
    if (!pipelineQueueHost) return;
    const items = getPipelineQueue();
    if (pipelineQueueHost.hidden !== !items.length) pipelineQueueHost.hidden = !items.length;
    const html = !items.length ? '' : `<section class="chat-queue-panel" aria-label="파이프라인 완료 후 전송 대기열">
      <ol class="chat-queue-list">${items.map((item) => {
        const time = item.at ? new Date(item.at).toLocaleTimeString() : '';
        const attNote = item.attachments?.length ? ` · 첨부 ${item.attachments.length}개` : '';
        return `<li data-pq-id="${esc(item.id)}">
          <div class="chat-queue-row">
            <span class="ums">${locked ? '완료 후 자동 전송 대기' : '전송 대기'}${time ? ` · ${esc(time)}` : ''}${attNote}${esc(queuedReviewLabel(item))}</span>
            <span class="row" style="gap:4px">
              ${!locked ? '<button type="button" class="btn-sm" data-pq-action="send-now">지금 보내기</button>' : ''}
              <button type="button" class="ghost btn-sm" data-pq-action="remove">제거</button>
            </span>
          </div>
          <div class="chat-queue-text">${esc(item.text || '(첨부 파일)')}</div>
        </li>`;
      }).join('')}</ol>
    </section>`;
    if (pipelineQueueHost._queueHTML !== html) {
      pipelineQueueHost.innerHTML = html;
      pipelineQueueHost._queueHTML = html;
    }
  };
  const dispatchQueuedPipelineItem = async (item) => {
    if (!item || !barHost.isConnected) return;
    if (item.cardTarget) return sendReply(false,item.text,item);
    commandDraft = [];
    repIn.value = item.text || '';
    if (item.attachments?.length) chatAttCtl.addPaths(item.attachments);
    setQuotedMsg(item.quote, false);
    await sendReply(false, '', item);
  };
  const flushPipelineQueue = async () => {
    if (flushingPipelineQueue || !barHost.isConnected) return;
    if (getActivePipelineLock()) return;
    const items = getPipelineQueue();
    if (!items.length) return;
    flushingPipelineQueue = true;
    try {
      while (items[0]?.auto && barHost.isConnected && !getActivePipelineLock()) {
        if (items !== getPipelineQueue() || items[0].startedAt !== findLiveTerm()?.startedAt ||
            resolvingArtifact || sendingReply || chatSendRecovery.has(recoveryKey) || repBtn.disabled ||
            (!items[0].cardTarget && (loadingSessionRefs.size || requestDraft().trim() || quotedMsg || chatAttCtl.hasItems() || chatAttCtl.isLoading()))) break;
        const next = items.shift();
        renderPipelineQueue(false);
        await dispatchQueuedPipelineItem(next);
        if (getActivePipelineLock()) break;
      }
    } finally {
      flushingPipelineQueue = false;
      renderPipelineQueue();
    }
  };
  if (pipelineQueueHost) {
    pipelineQueueHost.onclick = async (ev) => {
      const btn = ev.target.closest('[data-pq-action]');
      if (!btn) return;
      const row = btn.closest('[data-pq-id]');
      const id = row?.dataset.pqId;
      if (!id) return;
      const items = getPipelineQueue();
      const idx = items.findIndex((x) => x.id === id);
      if (idx < 0) return;
      if (btn.dataset.pqAction === 'remove') {
        items.splice(idx, 1);
        renderPipelineQueue();
      } else if (btn.dataset.pqAction === 'send-now' && !getActivePipelineLock()) {
        if (!items[idx].cardTarget && (requestDraft().trim() || quotedMsg || chatAttCtl.hasItems() || loadingSessionRefs.size))
          return toast('작성 중인 메시지를 먼저 보내거나 비워 주세요.');
        if (sendingReply || chatSendRecovery.has(recoveryKey) || repBtn.disabled || resolvingArtifact)
          return toast('이전 전송을 확인한 뒤 다시 시도하세요.');
        const [item] = items.splice(idx, 1);
        renderPipelineQueue(false);
        await dispatchQueuedPipelineItem(item);
      }
    };
  }
  let attachmentReady = false, attachmentsLoading = false, attachmentsFailed = false;
  let loadingSessionRefs = new Set();
  const syncPipelineLock = () => {
    const lock = getActivePipelineLock();
    const locked = Boolean(lock);
    if (pipelineLockBar && pipelineLockBar.hidden === locked) pipelineLockBar.hidden = !locked;
    const label = lock ? lock.label : '';
    if (pipelineLockTxt && pipelineLockTxt.textContent !== label) pipelineLockTxt.textContent = label;
    if (repIn) {
      if (repIn.disabled) repIn.disabled = false;
      const placeholder = locked ? '진행 중 · 지금 입력하면 완료 후 자동 전송 대기열에 등록됩니다' : '메시지 입력';
      if (repIn.placeholder !== placeholder) repIn.placeholder = placeholder;
    }
    renderPipelineQueue(locked);
    if (wasPipelineLocked !== locked) updateSendAvailability();
    // A review can finish while this session has no mounted composer.
    const queue = getPipelineQueue();
    if (suppressAutoFlush) queue.forEach(item => { item.auto = false; });
    if (!locked && queue[0]?.auto && !flushingPipelineQueue) queueMicrotask(flushPipelineQueue);
    suppressAutoFlush = false;
    wasPipelineLocked = locked;
    return lock;
  };
  if (pipelineLockCancel) {
    pipelineLockCancel.onclick = async () => {
      const lock = getActivePipelineLock();
      if (!lock) return syncPipelineLock();
      pipelineLockCancel.disabled = true;
      suppressAutoFlush = true;
      try {
        if (lock.source === 'server' && lock.id) {
          await api('/api/delegation/pipeline/cancel', { method: 'POST', body: { id: lock.id } }).catch(() => {});
          window.HUB_OPS?.upsertPipelineState?.({ id: lock.id, status: 'cancelled' });
          toast('후행 검토 대기를 중단했습니다');
        } else if (lock.source === 'local') {
          const entry = chatPipelineLocks.get(lock.key);
          if (entry) entry.cancelled = true;
          for (const cid of (lock.callIds || [])) window.HUB_DIRECT_CLI?.cancelCall?.(cid);
          chatPipelineLocks.delete(lock.key);
          toast(lock.kind === 'before-session' ? '대기 상태를 해제했습니다' : '사전 검토를 중단했습니다');
        }
      } finally {
        pipelineLockCancel.disabled = false;
        syncPipelineLock();
      }
    };
  }
  const onPipelineEvent = () => {
    if (!barHost.isConnected) {
      window.removeEventListener('hub:pipeline-change', onPipelineEvent);
      return;
    }
    syncPipelineLock();
  };
  window.addEventListener('hub:pipeline-change', onPipelineEvent, { signal: uiLifetime.signal });
  const sendError = $('[data-chat-send-error]', barHost);
  const sendNote = $('[data-chat-send-note]', barHost);
  const settingsBtn = $('[data-chat-settings]', barHost);
  const settingsBar = $('[data-chat-me]', barHost);
  const cancelSettings = $('[data-chat-cancel]', settingsBar);
  let earlierSettings, candidateRead, candidateTask, accountWait, accountNotice;
  let candidateFailed = false;
  const hideSettings = () => {
    settingsBar.hidden = true;
    settingsBtn.setAttribute('aria-expanded', 'false');
    (settingsBtn.getClientRects().length ? settingsBtn : $('[data-chat-tools]', barHost)).focus({preventScroll:true});
  };
  cancelSettings.onclick = () => {
    const prior = earlierSettings;
    if (!prior || applyBtn.disabled) return;
    accountWait = null;
    accSel.value = prior.accountId;
    userEditedSettings = prior.edited;
    void syncLocalChoice(prior);
    if (!localSelected()) meCtl?.syncFromTerm(prior.agent, prior.model, prior.effort);
    syncApplyBtn();
    hideSettings();
  };
  settingsBar.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || e.isComposing || e.keyCode === 229) return;
    e.preventDefault();
    e.stopPropagation();
    cancelSettings.click();
  });
  const rememberSettings = () => {
    earlierSettings = {...getConfig(),accountId:accSel.value,edited:userEditedSettings};
    const {model,effort} = earlierSettings;
    $('[data-chat-saved]',settingsBar).textContent = '현재 · ' +
      [accSel.selectedOptions[0]?.textContent,model || '기본 모델',effort].filter(Boolean).join(' · ');
  };
  settingsBtn.onclick = () => {
    if (!settingsBar.hidden) return cancelSettings.click();
    if (candidateFailed && !candidateTask) candidateTask = loadCandidates();
    rememberSettings();
    settingsBar.hidden = false;
    settingsBar.scrollTop = 0;
    settingsBtn.setAttribute('aria-expanded', 'true');
  };

  let baselineAccId = ltInit?.account?.id || `__cli__:${initAgent}`;
  let meCtl = null;
  let userEditedSettings = false;
  const termSigOf = (t) => (t ? `${t.id}|${t.agent || baseAgent}|${t.account?.id || ''}|${t.model || ''}|${t.effort || ''}|${t.serviceTier || ''}` : '');
  let lastSyncedTermSig = termSigOf(ltInit);
  const fastChk = $('[data-chat-fast]', barHost);
  const getSelectedAgent = () => accSel?.selectedOptions?.[0]?.dataset?.agent || initAgent;
  const localSelected = () => getSelectedAgent() === 'local';
  const localReady = () => !!(localServer.value && localModel.value && localEffort.value);
  const getConfig = () => {
    if (localSelected()) return { agent: 'local', account: localServer.value, model: localModel.value, effort: localEffort.value, serviceTier: '' };
    const me = meCtl ? meCtl.getValues() : { model: '', effort: '', serviceTier: '' };
    const st = getSelectedAgent() === 'codex' ? (me.serviceTier || (fastChk?.checked ? 'fast' : '')) : '';
    return { account: accSel?.value || `__cli__:${initAgent}`, agent: getSelectedAgent(), model: me.model || '', effort: me.effort || '', serviceTier: st };
  };

  const historyOnly = () => !!sid && state.sel.kind === 'recent' && !findLiveTerm() && !activeConsolePid;
  const needsAccount = () => historyOnly() && !accSel.value;
  const resumeHint = () => {
    if (state.sel.kind !== 'recent') return;
    const waiting = historyOnly();
    const target = providerName(getSelectedAgent());
    const label = needsAccount()
      ? (accountWait?.sending ? '계정 확인 후 전송' : candidateTask ? '저장 계정 확인 중…' : candidateFailed ? '계정 확인 실패 · 다시 시도' : '계정 선택 필요')
      : localSelected() && !localReady() ? '서버·모델 선택 필요' : '이어서 보내기';
    const hint = `${target} · ${label}`;
    if (waiting && connEl.classList.contains('chat-conn-hint')) {
      if (connEl.textContent !== hint) connEl.textContent = hint;
      const title = recentSession(sid)?.ideOnly ? 'IDE 기록을 새 CLI 세션에 전달합니다.' : hint;
      if (connEl.title !== title) connEl.title = title;
    }
    const aria = waiting ? hint : '대화 전송';
    if (!repBtn.classList.contains('is-sending') && repBtn.getAttribute('aria-label') !== aria) repBtn.setAttribute('aria-label', aria);
    const resume = $('#btnResume');
    if (resume) {
      if (resume.hidden === waiting) resume.hidden = !waiting;
      const title = `${target} · 입력하지 않고 세션만 이어 열기`;
      if (resume.title !== title) {
        resume.title = title;
        resume.setAttribute('aria-label', resume.textContent.trim() + ' · ' + title);
      }
    }
    const status = $('[data-history-origin]');
    const origin = providerName(baseAgent) + (waiting ? ' · 기록 열람 중' : ' · 연결됨');
    if (status && status.textContent !== origin) status.textContent = origin;
  };
  const checkLaunchChoice = () => {
    if (!needsAccount() && !(historyOnly() && localSelected() && !localReady())) return '';
    if (needsAccount() && candidateFailed) return '저장 계정을 확인하지 못했습니다. 연결 후 다시 시도하세요.';
    if (settingsBar.hidden) settingsBtn.click();
    if (needsAccount()) accSel.focus();
    return needsAccount() ? '저장한 계정을 찾을 수 없습니다. 사용할 계정을 선택하세요.' : '로컬 LLM 서버, 모델, 추론 성능을 확인하세요.';
  };

  const paintApplyBtn = (visible, title, label = '변경 적용', primary = true) => {
    if (applyBtn.hidden === visible) applyBtn.hidden = !visible;
    if (applyBtn.textContent !== label) applyBtn.textContent = label;
    applyBtn.classList.toggle('primary', primary);
    if (applyBtn.title !== title) applyBtn.title = title;
  };
  const syncApplyBtn = () => {
    if (!applyBtn || !barHost.isConnected) return;
    const cfg = getConfig();
    resumeHint();
    if (prefKey && settingsBar.hidden && !needsAccount()) chatLaunchPrefs.set(prefKey, cfg);
    if (applyBtn.disabled) return;
    if (cfg.agent === 'local') {
      paintApplyBtn(localReady(), '선택한 서버와 모델로 대화를 엽니다');
      return;
    }
    const lt = findLiveTerm();
    if (lt) {
      const ltAgent = lt.agent || baseAgent;
      const ltAcc = lt.account?.id || baselineAccId || `__cli__:${ltAgent}`;
      const accChanged = cfg.account !== ltAcc && !(cfg.account === `__cli__:${ltAgent}` && !lt.account?.id);
      const fastDiff = cfg.agent === 'codex' && (cfg.serviceTier === 'fast') !== (lt.serviceTier === 'fast');
      const dirty = accChanged || cfg.agent !== ltAgent || cfg.model !== (lt.model || '') || cfg.effort !== (lt.effort || '') || fastDiff;
      if (!dirty) userEditedSettings = false;
      paintApplyBtn(dirty, '선택한 계정 · CLI · 모델 · 추론 성능으로 대화를 이어서 다시 시작합니다');
    } else if (!activeConsolePid) {
      const accDiff = !!cfg.account && !cfg.account.startsWith('__cli__:') && cfg.account !== baselineAccId;
      const nonDefault = cfg.agent !== baseAgent || accDiff || !!cfg.model || !!cfg.effort;
      const label = cfg.agent !== baseAgent ? '이 CLI로 이어하기' : '이 설정으로 열기';
      paintApplyBtn(nonDefault, '선택한 계정 · CLI · 모델 · 추론 성능으로 터미널을 열어 이어갑니다', label, false);
    } else if (!applyBtn.hidden) {
      applyBtn.hidden = true;
    }
  };

  const loadLocalEffort = async (restore) => {
    const request = ++localRequest;
    localEffort.replaceChildren();
    syncApplyBtn();
    if (!localModel.value) return;
    try {
      const query = new URLSearchParams({ server: localServer.value, model: localModel.value });
      const { efforts } = await api('/api/local-llm/servers?' + query, { requireOk: true });
      if (request !== localRequest || !localSelected()) return;
      localEffort.replaceChildren(...efforts.map(id => new Option(localEffortLabels[id] || id, id)));
      const saved = restore?.agent === 'local' ? {serverId:restore.account, account:restore.model, effort:restore.effort} : localRunPreference();
      if (saved.serverId === localServer.value && saved.account === localModel.value && efforts.includes(saved.effort)) localEffort.value = saved.effort;
      localStatus.textContent = localServerName(localServers.find(item => item.id === localServer.value)) + ' · 대화·첨부 내용과 도구 결과를 보냅니다.';
      syncApplyBtn();
    } catch (error) { if (request === localRequest) localStatus.textContent = error.message; }
  };
  const loadLocalModels = (restore) => {
    const models = localServers.find(item => item.id === localServer.value)?.models || [];
    localModel.replaceChildren(...models.map(id => new Option(id, id)));
    const saved = restore?.agent === 'local' ? {serverId:restore.account, account:restore.model} : localRunPreference();
    if (saved.serverId === localServer.value && models.includes(saved.account)) localModel.value = saved.account;
    void loadLocalEffort(restore);
  };
  localServer.onchange = loadLocalModels;
  localModel.onchange = loadLocalEffort;
  const syncLocalChoice = async (restore) => {
    const local = localSelected();
    barHost.querySelectorAll('[data-local-choice]').forEach(field => { field.hidden = !local; });
    for (const attr of ['data-chat-model-pick', 'data-chat-effort']) {
      $('[' + attr + ']', barHost).closest('label').hidden = local;
    }
    $('[data-chat-model]', barHost).hidden = local;
    localStatus.hidden = !local;
    const request = ++localRequest;
    if (!local) return;
    localStatus.textContent = '서버 목록을 불러오는 중…';
    localEffort.replaceChildren();
    syncApplyBtn();
    try {
      const { servers = [] } = await api('/api/local-llm/servers', { requireOk: true });
      if (request !== localRequest || !localSelected()) return;
      localServers = servers.filter(server => server.models?.length);
      localServer.replaceChildren(...localServers.map(server => new Option(localServerName(server), server.id)));
      const saved = restore?.agent === 'local' ? {serverId:restore.account, account:restore.model, effort:restore.effort} : localRunPreference();
      if (localServers.some(server => server.id === saved.serverId)) localServer.value = saved.serverId;
      if (!localServers.length) localStatus.textContent = '설정에서 로컬 LLM 서버를 등록하세요.';
      loadLocalModels(restore);
    } catch (error) { if (request === localRequest) localStatus.textContent = error.message; }
  };

  if (typeof createCliModelEffortController === 'function') {
    meCtl = createCliModelEffortController({
      modelPick: $('[data-chat-model-pick]', barHost),
      modelIn: $('[data-chat-model]', barHost),
      effortSel: $('[data-chat-effort]', barHost), fastChk: $('[data-chat-fast]', barHost), fastWrap: $('[data-chat-fast-wrap]', barHost),
      initialKind: initAgent, initialModel: initModel, initialEffort: initEffort, initialServiceTier: ltInit?.serviceTier || '',
      useSavedDefaults: !ltInit, persistDefaults: false, getAccount: () => accSel?.value || '',
      onChange: () => { userEditedSettings = true; syncApplyBtn(); },
    });
  }

  accSel.onchange = () => {
    accountNotice?.remove();
    userEditedSettings = true;
    const nextAg = getSelectedAgent();
    void syncLocalChoice();
    if (nextAg === 'local') return;
    const accVal = accSel.value;
    const accSaved = typeof readSavedAccountPref === 'function' ? readSavedAccountPref(accVal, nextAg) : null;
    if (accSaved) meCtl?.setCli(nextAg, accSaved.model, accSaved.effort);
    else meCtl?.setCli(nextAg);
    syncApplyBtn();
    if (commandDraft[0]?.kind === 'CLI') {
      const draft = requestDraft();
      commandDraft = [];
      repIn.value = draft;
    }
    slash?.syncCommand(true);
  };

  const loadCandidates = async () => {
    candidateFailed = false;
    accountNotice?.remove();
    if (needsAccount() && accSel.selectedOptions[0]) accSel.selectedOptions[0].textContent = '저장 계정 확인 중…';
    candidateRead?.abort();
    candidateRead = new AbortController();
    const signal = AbortSignal.any([uiLifetime.signal,candidateRead.signal]);
    try {
      const receivePrefs = window.beginAccountPrefsRead?.();
      const path = `/api/switch/candidates?id=${encodeURIComponent(sid || '')}${activeTermId ? `&term=${encodeURIComponent(activeTermId)}` : ''}`;
      const opts = { requireOk:true, signal:AbortSignal.any([signal,AbortSignal.timeout(10000)]) };
      const r = await api(path,opts).catch(async error => {
        if (!accountWait || opts.signal.aborted || (error.name !== 'TypeError' && ![502,503,504].includes(error.status))) throw error;
        await new Promise(resolve => setTimeout(resolve,350));
        if (!accountWait || opts.signal.aborted || !barHost.isConnected || navigator.onLine === false) throw error;
        return api(path,opts);
      });
      if (signal.aborted || !barHost.isConnected) return;
      receivePrefs?.(r?.accountPrefs);
      if (!Array.isArray(r?.candidates)) throw new Error('Invalid account list');
      const edited = userEditedSettings ? getConfig() : null;
      const explicit = edited && accSel.value ? edited : null;
      const lt = findLiveTerm();
      const curTermAgent = lt?.agent || baseAgent;
      const curAccFromResp = r.candidates.find((c) => c.current && (c.agent || 'claude') === curTermAgent);
      if (curAccFromResp) baselineAccId = curAccFromResp.id;

      const cliOrder = [curTermAgent, ...['claude', 'codex', 'agy'].filter((k) => k !== curTermAgent)];
      const frag = document.createDocumentFragment();
      for (const cliKey of cliOrder) {
        const list = r.candidates.filter((c) => (c.agent || 'claude') === cliKey);
        const og = document.createElement('optgroup');
        og.label = providerName(cliKey);
        if (list.length) {
          for (const c of list) {
            const opt = new Option(`${c.label}${c.current ? ' · 현재' : ''}`, c.id);
            opt.dataset.agent = c.agent || cliKey;
            og.appendChild(opt);
          }
        }
        if (!list.length || edited?.account === `__cli__:${cliKey}`) {
          const opt = new Option(`${providerName(cliKey)} (기본 로그인)`, `__cli__:${cliKey}`);
          opt.dataset.agent = cliKey;
          og.appendChild(opt);
        }
        frag.appendChild(og);
      }
      if (state.features?.localLlm) {
        const option = new Option('로컬 LLM', '__cli__:local');
        option.dataset.agent = 'local';
        frag.appendChild(option);
      }
      accSel.replaceChildren(frag);

      const savedDefForInit = (!lt && typeof readSavedCliDefaults === 'function') ? readSavedCliDefaults(initAgent) : { account: '' };
      const savedAccOpt = savedDefForInit.account
        ? [...accSel.options].find((o) => o.value === savedDefForInit.account && o.dataset.agent === initAgent)
        : null;
      const options = [...accSel.options];
      const accountOption = (cfg) => cfg && options.find(o => o.value === cfg.account && o.dataset.agent === cfg.agent);
      const saved = verifyAccount && !lt ? { agent:initAgent, account:expectedAccount } : savedPref;
      const current = lt?.account?.id && { agent:curTermAgent, account:lt.account.id };
      const chosen = accountOption(explicit) || (explicit && options.find(o => o.dataset.agent === explicit.agent))
        || accountOption(current) || (!lt && accountOption(saved))
        || (curAccFromResp && accountOption({ account: curAccFromResp.id, agent: curAccFromResp.agent || 'claude' }))
        || savedAccOpt || options.find(o => o.dataset.agent === initAgent) || options[0];
      baselineAccId = curAccFromResp?.id || [...accSel.options].find((o) => o.dataset.agent === baseAgent)?.value || baselineAccId;
      const wanted = explicit || saved;
      if (!lt && historyOnly() && wanted?.account && wanted.agent !== 'local'
        && !wanted.account.startsWith('__cli__:') && !accountOption(wanted)) {
        const placeholder = new Option('계정 선택 필요', '');
        placeholder.dataset.agent = wanted.agent;
        placeholder.disabled = true;
        accSel.prepend(placeholder);
        placeholder.selected = true;
      } else if (chosen) chosen.selected = true;
      const curSelectedAg = getSelectedAgent();
      if (curSelectedAg === 'local') {
        userEditedSettings = true;
        void syncLocalChoice();
        return;
      }
      const postDef = (!lt && typeof readSavedAccountPref === 'function')
        ? readSavedAccountPref(accSel.value, curSelectedAg)
        : ((!lt && typeof readSavedCliDefaults === 'function') ? readSavedCliDefaults(curSelectedAg) : { model: '', effort: '' });
      const postModel = lt ? (lt.model || '') : (savedPref ? initModel : postDef.model);
      const postEffort = lt ? (lt.effort || '') : (savedPref ? initEffort : postDef.effort);
      if (edited) meCtl?.setCli(curSelectedAg, edited.model, edited.effort);
      else if (lt && meCtl?.syncFromTerm) meCtl.syncFromTerm(curSelectedAg, postModel, postEffort);
      else meCtl?.setCli(curSelectedAg, postModel, postEffort);
      if (lt) lastSyncedTermSig = termSigOf(lt);
      if (!settingsBar.hidden) {
        if (!edited) rememberSettings();
        else if (!earlierSettings?.accountId && accountOption(saved)) earlierSettings.accountId = saved.account;
      }
      syncApplyBtn();
    } catch {
      if (signal.aborted || !barHost.isConnected) return;
      candidateFailed = true;
      if (needsAccount() && accSel.selectedOptions[0]) accSel.selectedOptions[0].textContent = '계정 확인 실패 · 다시 시도';
    } finally {
      if (!signal.aborted) {
        candidateTask = null;
        if (barHost.isConnected) resumeHint();
      }
    }
  };
  candidateTask = loadCandidates();

  // A delayed lookup can only release the original action for this exact draft and account.
  const pendingAccount = () => needsAccount() && (candidateTask || candidateFailed);
  const awaitAccount = async (sending = false) => {
    if (accountWait) return false;
    const attachments = () => JSON.stringify(chatAttCtl.snapshot());
    const intent = accountWait = { sid, sending, text:requestDraft(), quote:quotedMsg, files:attachments() };
    candidateTask ||= loadCandidates();
    resumeHint();
    try {
      await candidateTask;
      return accountWait === intent && !uiLifetime.signal.aborted && barHost.isConnected
        && historyOnly() && state.sel.id === sid && !chatAttCtl.isLoading() && !loadingSessionRefs.size
        && intent.sid === sid && intent.text === requestDraft() && intent.quote === quotedMsg && intent.files === attachments()
        && (needsAccount() || (accSel.value === expectedAccount && getSelectedAgent() === initAgent));
    } finally {
      if (accountWait === intent) {
        accountWait = null;
        if (barHost.isConnected) resumeHint();
      }
    }
  };
  if (verifyAccount) barHost.addEventListener('input', () => {
    if (!accountWait) return;
    accountWait = null;
    resumeHint();
  }, {signal:uiLifetime.signal});

  // Identical polling results must keep the status nodes and their animations alive.
  const paintConnection = (html, title) => {
    if (connEl.innerHTML !== html) connEl.innerHTML = html;
    const next = title ?? connEl.textContent.trim();
    if (connEl.title !== next) connEl.title = next;
  };
  const linkedButton=document.createElement('button');
  linkedButton.type='button';
  linkedButton.className='btn-sm';
  linkedButton.hidden=true;
  linkedButton.onclick=()=>{
    const source=findLiveTerm(), peer=source?.linkedTerm;
    if(!peer || !state.terms.some(t=>t.id===peer.id && t.startedAt===peer.startedAt &&
       t.exited===null && t.sessionId===source.sessionId && t.pid>0))return void refreshOverview();
    select({kind:'term',id:peer.id},'chat');
  };
  barHost.prepend(linkedButton);
  const syncConn = () => {
    if (!barHost.isConnected) return;
    const lt = findLiveTerm();
    const peer=lt?.linkedTerm;
    if(linkedButton.hidden!==!peer)linkedButton.hidden=!peer;
    if(peer){
      const label='같은 대화 · 실행 터미널 열기 t:'+peer.id;
      if(linkedButton.textContent!==label)linkedButton.textContent=label;
    }
    const queueTerm = lt?.queuedChatState ? lt
      : state.terms.find(t => t.queuedChatState && (String(t.id) === activeTermId || (sid && t.sessionId === sid)))
        || lt || state.terms.find(t => String(t.id) === activeTermId);
    syncQueue(queueTerm && sameConversation(queueTerm) ? queueTerm : null, historySid);
    slash?.syncCommand();
    const reviewPick=$('[data-cooperate]',barHost);
    if(reviewPick){
      const hidden=!lt || !chatHost || !['claude','codex','agy'].includes(lt.agent) || !!(lt.projectTask||lt.research);
      if (reviewPick.hidden!==hidden) reviewPick.hidden=hidden;
      for (const option of reviewPick.options) {
        const disabled=option.value===lt?.agent;
        if (option.disabled!==disabled) option.disabled=disabled;
      }
    }
    const directRunning = typeof isDirectCallRunning === 'function' && isDirectCallRunning(resolveTermSessionId(lt) || sid || '', lt?.id || activeTermId || '');
    if (lt) {
      activeTermId = String(lt.id);
      const curSig = termSigOf(lt);
      if (curSig !== lastSyncedTermSig) {
        lastSyncedTermSig = curSig;
        if (!userEditedSettings) {
          const ltAgent = lt.agent || baseAgent;
          if (accSel) {
            const wantOpt = [...accSel.options].find((o) => (lt.account?.id ? o.value === lt.account.id : o.dataset.agent === ltAgent));
            if (wantOpt) accSel.value = wantOpt.value;
          }
          if (meCtl?.syncFromTerm) meCtl.syncFromTerm(ltAgent, lt.model || '', lt.effort || '');
          else meCtl?.setCli(ltAgent, lt.model || '', lt.effort || '');
        }
      }
      const meta = typeof termStatusMeta === 'function' ? termStatusMeta(lt) : null;
      const st = meta ? meta.state : termStateOf(lt);
      const dotCls = meta ? meta.dot : (st === 'busy' ? 'busy' : 'idle');
      const stTxt = meta ? meta.shortLabel : (st === 'busy' ? '실행 중' : '대기');
      const meBadge = [lt.model, lt.effort].filter(Boolean).join('/');
      const queueNote = st === 'busy' ? ' · 전송 시 대기열' : '';
      paintConnection(`<span class="dot ${dotCls}" style="width:7px;height:7px"></span><span>${esc(stTxt)}${queueNote}</span>`,
        `터미널 t:${lt.id} 연결됨 · ${stTxt}${queueNote}${meBadge ? ` · ${meBadge}` : ''}`);
    } else if (directRunning) {
      paintConnection('<span class="dot busy" style="width:7px;height:7px"></span><span>실행 중</span>', '직접 호출 · 실행 중');
    } else if (consoleLink && !consoleLink.canSend()) {
      paintConnection('외부 창 · 읽기 전용');
    } else if (activeConsolePid) {
      paintConnection('<span class="dot idle" style="width:7px;height:7px"></span><span>콘솔 연결됨</span>', `콘솔 pid:${activeConsolePid} 연결됨`);
    } else if (state.sel.kind !== 'recent' && sid && typeof recentSession === 'function' && recentSession(sid)?.ideOnly) {
      paintConnection(`<span class="badge">IDE</span> <span class="ums" style="margin:0">Antigravity IDE 전용 기록 · 입력 시 새 CLI 세션으로 맥락을 자동 인계합니다</span>`);
    } else if (state.sel.kind !== 'recent') {
      paintConnection(`<span class="ums" style="margin:0">연결된 터미널 없음 · 입력 시 세션을 이어 열어 전송합니다</span>`);
    }
    connEl.classList.toggle('chat-conn-hint', !lt && !activeConsolePid && !directRunning);
    syncApplyBtn();
    syncPipelineLock();
    const isBusyNow = !!(lt && termStateOf(lt) === 'busy') || !!directRunning;
    const curCwd = lt?.cwd || cwd || '';
    const hasTyped = !!requestDraft().trim();
    window.HUB_UX?.syncSmartFollowups?.(smartChipsEl, {
      cwd: curCwd,
      agent: lt?.agent || getSelectedAgent(),
      chatHost,
      isBusy: isBusyNow,
      hasText: hasTyped,
      onOpenGit: showGitChanges,
      onRunPrompt: (txt, autoSend) => {
        if (!repIn) return;
        repIn.value = txt;
        fitRep();
        if (autoSend) sendReply();
        else repIn.focus();
      },
    });
    window.HUB_UX?.syncTopIconBadges?.({ term: lt, cwd: curCwd, sid });
    window.HUB_UX?.syncQuotaChip?.(connBarEl, {
      agent: lt?.agent || getSelectedAgent(),
      accountId: lt?.account?.id || lt?.accountId || accSel?.value || '',
      term: lt,
      sid,
    });
    window.HUB_UX?.syncGpuChip?.();
    window.HUB_UX?.syncFloatingDirectPill?.();
  };
  barHost._syncWorkspaceState = (changedCwd) => {
    const current = findLiveTerm()?.cwd || cwd;
    if (current?.toLowerCase() === changedCwd?.toLowerCase()) syncConn();
  };
  const canPreview = term => typeof openPreviewLab === 'function' && term?.startedAt &&
    ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const showGitChanges = barHost._openGit = async () => {
    const current = findLiveTerm();
    const targetCwd = current?.cwd || cwd;
    if (!targetCwd && !(window.HUB_RELAY_NATIVE && state.features?.gitTargetReview && current)) return;
    if (typeof window.openSessionGit === 'function') return window.openSessionGit(targetCwd);
    try {
      const r = await api(`/api/session/git-summary?cwd=${encodeURIComponent(targetCwd)}&diff=1`, { requireOk: true });
      if (!barHost.isConnected) return;
      if (!r?.isGit) return toast('Git 저장소 정보를 확인할 수 없습니다.');
      const filesHtml = (r.statusLines || []).map((l) => `<div><code>${esc(l)}</code></div>`).join('') || '<div class="empty">변경된 파일이 없습니다</div>';
      const diffHtml = r.diffText ? `<pre class="mono" style="margin-top:10px;padding:10px;border-radius:8px;background:var(--screen);color:var(--screen-text);overflow:auto;max-height:55vh;font-size:12px;line-height:1.45">${diffMarkup(r.diffText).html}</pre>` : '';
      openDrawer({
        title: `작업 폴더 변경 내역 (${r.filesCount}개)`,
        width: 680,
        bodyHTML: `<div style="display:flex;flex-direction:column;gap:6px">${filesHtml}${diffHtml}</div>`,
      });
    } catch (err) { if (barHost.isConnected) toast(err.message || '변경 내역을 불러오지 못했습니다.', 4000, 'danger'); }
  };
  syncConn();
  const connTimer = setInterval(() => {
    if (!barHost.isConnected) return barHost._disposeComposerUI();
    // Queue dispatch must continue even when its dock pane is closed.
    if (document.hidden || barHost.closest('[hidden]')) syncPipelineLock();
    else syncConn();
  }, 1500);
  uiLifetime.signal.addEventListener('abort', () => clearInterval(connTimer), { once: true });

  const directBar = $('[data-direct-cli-bar]', barHost);
  const directBadge = $('[data-direct-badge]', barHost);
  const mainReview = $('[data-main-review]',barHost);
  const directAccSel = $('[data-direct-acc]', barHost);
  const directModelSel = $('[data-direct-model]', barHost);
  const directEffSel = $('[data-direct-effort]', barHost);
  let directAgentShown = '', directVersion = 0;
  const syncDirectCliBar = async (forceRefresh = false, explicitModel) => {
    if (!directBar || !repIn) return;
    const draft=requestDraft().trimStart();
    const m = /^@(claude|codex|agy|gflow|local)(?:\s|$)/i.exec(draft);
    const compare=/^(?:@compare|\/(?:compare|비교))(?:\s|$)/i.test(draft);
    const owner=findLiveTerm();
    const eligible=owner?.startedAt && !owner.research && !owner.projectMerge && ['codex','claude','agy'].includes(owner.agent);
    mainReview.parentElement.hidden=!(eligible && (compare || (m && !/^(gflow|local)$/i.test(m[1]))));
    for (const field of directBar.querySelectorAll('.chat-me-field')) field.hidden=compare;
    if (compare && eligible) {
      directVersion++;
      directAgentShown='';
      directBadge.textContent='AI 비교';
      directBar.hidden=false;
      return;
    }
    if (!m) {
      if (!directBar.hidden) directBar.hidden = true;
      if (directAgentShown) directVersion++;
      directAgentShown = '';
      return;
    }
    const ag = m[1].toLowerCase();
    directBar.hidden = false;
    if (!forceRefresh && directAgentShown === ag) return;
    directAgentShown = ag;
    const version=++directVersion;
    const current=()=>directBar.isConnected && version===directVersion;
    directEffSel.disabled=false;
    directEffSel.title='';
    directModelSel.onchange=null;
    if (directBadge) directBadge.textContent = ag === 'gflow' ? '@gflow 이미지 · 영상 생성' : `@${providerName(ag)} 직접 호출`;
    const pref = window.HUB_DIRECT_CLI.getPref(ag);
    const delCfg = window.__hubDelegationConfig || {};
    const initAcc = delCfg.accounts?.[ag] || pref.account;
    const recent = ag==='agy' && pref.successAccount===initAcc ? pref.successModel : undefined;
    const initModel = explicitModel ?? (delCfg.models?.[ag] || (recent ?? pref.model));
    const initEff = delCfg.efforts?.[ag] || pref.effort;
    directAccSel.previousElementSibling.textContent = ag === 'local' ? '서버' : '호출 계정';
    directAccSel.setAttribute('aria-label', ag === 'local' ? '로컬 LLM 서버' : '외부 CLI 호출 계정');
    directModelSel.setAttribute('aria-label', ag === 'local' ? '로컬 LLM 모델' : '외부 CLI 모델');
    if (ag === 'local') {
      directAccSel.replaceChildren();
      directModelSel.replaceChildren();
      directEffSel.replaceChildren(new Option('불러오는 중…',''));
      directEffSel.disabled=true;
      try {
        const data = await api('/api/local-llm/servers', { requireOk: true });
        if (!current()) return;
        const servers = (data.servers || []).filter(server => server.models?.length);
        directAccSel.replaceChildren(...servers.map(server => new Option(server.label || server.id, server.id)));
        if (servers.some(server => server.id === initAcc)) directAccSel.value = initAcc;
        if (!servers.length) {
          directBadge.textContent='서버 설정 확인';
          return;
        }
        let lookup=0;
        const selectEffort = async () => {
          const request=++lookup;
          const query=new URLSearchParams({server:directAccSel.value,model:directModelSel.value});
          directEffSel.disabled=true;
          directEffSel.replaceChildren(new Option('불러오는 중…',''));
          let values, warning='';
          try {
            values=(await api('/api/local-llm/servers?'+query,{requireOk:true})).efforts;
          } catch (e) { warning=e.message; }
          if (!current() || request!==lookup) return;
          if (!values?.length) values=['auto'];
          directEffSel.title=warning;
          directEffSel.replaceChildren(...values.map(id=>new Option(localEffortLabels[id] || id,id)));
          if (values.includes(initEff)) directEffSel.value=initEff;
          directEffSel.disabled=false;
          updateSendAvailability();
        };
        directModelSel.onchange=selectEffort;
        const selectModel = () => {
          const server = servers.find(item => item.id === directAccSel.value);
          directModelSel.replaceChildren(...(server?.models || []).map(id => new Option(id, id)));
          if (server?.models.includes(initModel)) directModelSel.value = initModel;
          void selectEffort();
        };
        directAccSel.onchange = selectModel;
        selectModel();
      } catch (error) {
        if (current() && directBadge) directBadge.textContent = error.message;
      }
      return;
    }
    directAccSel.onchange = null;
    // A fast Enter must not reuse the previous provider's selections.
    directAccSel.replaceChildren(new Option(initAcc, initAcc));
    directModelSel.replaceChildren(new Option(initModel || '자동 기본 모델', initModel));
    directEffSel.replaceChildren(new Option(initEff, initEff));
    const [cands, cliOpts] = await Promise.all([
      window.HUB_DIRECT_CLI.getCandidates(),
      window.HUB_DIRECT_CLI.getCliOptions(),
    ]);
    if (!current()) return;
    if (ag === 'gflow' && !cliOpts?.gflowEnabled && !state.agyBenefitsCli?.gflow) {
      directBar.hidden = true;
      directAgentShown = '';
      return;
    }
    if (directAccSel) directAccSel.innerHTML = window.HUB_DIRECT_CLI.buildAccountOptionsHTML(ag, cands, initAcc);
    if (directModelSel) directModelSel.innerHTML = window.HUB_DIRECT_CLI.buildModelOptionsHTML(ag, cliOpts, initModel);
    if (directEffSel) {
      directEffSel.innerHTML = window.HUB_DIRECT_CLI.buildEffortOptionsHTML(initEff, ag, cliOpts);
      window.HUB_DIRECT_CLI.setPref(ag, { effort: directEffSel.value });
    }
  };
  directAccSel?.addEventListener('change', () => {
    if (directAgentShown) window.HUB_DIRECT_CLI.setPref(directAgentShown, { account: directAccSel.value });
  });
  directModelSel?.addEventListener('change', () => {
    if (directAgentShown) window.HUB_DIRECT_CLI.setPref(directAgentShown, { model: directModelSel.value });
  });
  directEffSel?.addEventListener('change', () => {
    if (directAgentShown) window.HUB_DIRECT_CLI.setPref(directAgentShown, { effort: directEffSel.value });
  });

  // @ Mention & Direct Model Picker (anchored right above .chat-reply-in)
  const replyRow = repIn.parentElement;
  replyRow?.classList.add('slash-anchor');
  const mentionMenu = document.createElement('div');
  mentionMenu.className = 'slash-menu';
  mentionMenu.setAttribute('role', 'listbox');
  mentionMenu.setAttribute('aria-label', 'CLI 및 모델 직접 호출');
  mentionMenu.hidden = true;
  replyRow?.append(mentionMenu);

  let mentionItems = [];
  let mentionActive = 0;
  const closeMention = () => {
    if (!mentionMenu.hidden) mentionMenu.hidden = true;
    if (mentionItems.length) mentionItems = [];
  };
  const setMentionActive = (idx) => {
    mentionActive = Math.max(0, Math.min(idx, mentionItems.length - 1));
    [...mentionMenu.querySelectorAll('[role=option]')].forEach((el, i) => {
      el.setAttribute('aria-selected', String(i === mentionActive));
      if (i === mentionActive) {
        el.scrollIntoView({ block: 'nearest' });
        window.hubStyleFx?.glide?.(el);
      }
    });
  };
  const applyMentionChoice = (item) => {
    if (!item) return;
    const after = repIn.value.replace(/^\s*@[^\s]*\s?/, '');
    if (item.model !== undefined) {
      window.HUB_DIRECT_CLI.setPref(item.agent, { model: item.model });
    }
    repIn.value = `@${item.agent} ${after}`;
    const pos = `@${item.agent} `.length;
    repIn.setSelectionRange(pos, pos);
    closeMention();
    fitRep();
    syncDirectCliBar(true,item.model);
    repIn.focus();
  };
  let directServers;
  const syncMentionPicker = async () => {
    if (!repIn || document.activeElement !== repIn) return closeMention();
    const val = repIn.value;
    const caret = repIn.selectionStart ?? val.length;
    const before = val.slice(0, caret);
    const m = /^\s*@([a-zA-Z0-9._:-]*)$/.exec(before);
    if (!m) return closeMention();
    const q = m[1].toLowerCase();
    const cliOpts = await window.HUB_DIRECT_CLI.getCliOptions();
    if (!repIn.isConnected || document.activeElement !== repIn) return closeMention();
    if (repIn.value !== val) return;
    const hasGflow = Boolean(cliOpts?.gflowEnabled || state.agyBenefitsCli?.gflow);
    const cliList = [
      ...(state.features?.localLlm ? [{ grp: 'API 직접 호출', agent: 'local', title: '@local', desc: '등록된 로컬 LLM 모델 호출' }] : []),
      { grp: 'CLI 직접 호출', agent: 'claude', title: '@claude', desc: 'Claude Code 직접 호출 (기본/저장된 모델)' },
      { grp: 'CLI 직접 호출', agent: 'codex', title: '@codex', desc: 'Codex CLI 직접 호출 (기본/저장된 모델)' },
      ...(cliOpts?.agyDisabled ? [] : [{ grp: 'CLI 직접 호출', agent: 'agy', title: '@agy', desc: 'Antigravity CLI 직접 호출 (기본/저장된 모델)' }]),
      ...(hasGflow ? [{ grp: 'CLI 직접 호출', agent: 'gflow', title: '@gflow', desc: 'Google Flow 이미지(Nano Banana) · 영상(Veo) 생성' }] : []),
    ];
    const modelEntries = [];
    for (const ag of ['codex', 'claude', ...(cliOpts?.agyDisabled ? [] : ['agy']), ...(hasGflow ? ['gflow'] : [])]) {
      const models = Array.isArray(cliOpts?.[ag]?.models) ? cliOpts[ag].models : [];
      for (const mod of models.slice(0, 12)) {
        const id = String(mod?.id || '').trim();
        if (!id) continue;
        modelEntries.push({
          grp: `${ag === 'gflow' ? 'Google Flow' : providerName(ag)} 모델 바로 호출`,
          agent: ag,
          model: id,
          title: `@${ag}`,
          desc: `${mod.label || id}`,
          tag: id,
        });
      }
    }
    const all = [...cliList, ...modelEntries];
    mentionItems = all.filter((it) => {
      if (!q) return true;
      return `${it.agent} ${it.title} ${it.desc} ${it.model || ''}`.toLowerCase().includes(q);
    }).slice(0, 18);
    if (!mentionItems.length) return closeMention();

    let lastGrp = '';
    mentionMenu.innerHTML = mentionItems.map((it, i) => {
      const hd = it.grp !== lastGrp ? `<div class="slash-group" aria-hidden="true">${esc(it.grp)}</div>` : '';
      lastGrp = it.grp;
      return `${hd}<div role="option" data-m-idx="${i}" class="slash-option" aria-selected="${i === 0}">
        <strong>${esc(it.title)}</strong><span>${esc(it.desc)}</span>${it.model ? `<small>${esc(it.model)}</small>` : ''}
      </div>`;
    }).join('');
    mentionMenu.hidden = false;
    setMentionActive(0);
    const localRow = mentionItems.findIndex(item => item.agent === 'local');
    if (localRow >= 0) {
      directServers ||= api('/api/local-llm/servers',{requireOk:true}).then(r => r.servers || []).catch(() => {directServers = null; return [];});
      const servers = (await directServers).filter(s => s.models?.length);
      if (repIn.value !== val || mentionMenu.hidden) return;
      const pref = window.HUB_DIRECT_CLI.getPref('local'), config = window.__hubDelegationConfig || {};
      const server = servers.find(s => s.id === (config.accounts?.local || pref.account)) || servers[0];
      const model = config.models?.local || pref.model;
      const desc = mentionMenu.querySelector(`[data-m-idx="${localRow}"] > span`);
      if (desc) desc.title = desc.textContent = server ? (server.label || server.id) + ' · ' + (server.models.includes(model) ? model : server.models[0]) : '서버 설정 확인';
    }
  };
  mentionMenu.addEventListener('pointerdown', (e) => {
    const opt = e.target.closest('[data-m-idx]');
    if (!opt) return;
    e.preventDefault();
    applyMentionChoice(mentionItems[Number(opt.dataset.mIdx)]);
  });
  repIn.addEventListener('keydown', (e) => {
    if (e.isComposing || e.keyCode === 229 || mentionMenu.hidden || !mentionItems.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); e.stopImmediatePropagation(); setMentionActive((mentionActive + 1) % mentionItems.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); e.stopImmediatePropagation(); setMentionActive((mentionActive - 1 + mentionItems.length) % mentionItems.length); }
    else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); e.stopImmediatePropagation(); applyMentionChoice(mentionItems[mentionActive]); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeMention(); }
  }, true);
  repIn.addEventListener('blur', () => setTimeout(closeMention, 140));

  let draftKey = sid || resolveTermSessionId(ltInit)
    || (activeTermId ? termDraftKey(activeTermId) : consolePid ? `con:${consolePid}` : '');
  let draftSaveTimer = null, draftStartedAt = ltInit?.startedAt;
  let restoredSend, uneditedFallback, lastSidebarDraft = '';
  let pasteHintTimer = null;
  const comparisonSent=text=>{
    if(!repIn.isConnected || !text || requestDraft().trim()!==text || commandDraft.length || quotedMsg || chatAttCtl.hasItems())return;
    clearRequestDraft();
    repHist?.sent(text,{preserveNewerDraft:true});
    fitRep();
    syncInputIntent();
  };
  const suggestComparison=typeof candidateSuggestion==='function' && candidateSuggestion(replyRow,()=>{
    const term=findLiveTerm();
    return term?.startedAt && !term.meta?.remoteRun && {term:term.id,startedAt:term.startedAt};
  },comparisonSent);
  const syncInputIntent = () => {
    const text = requestDraft();
    if (suggestComparison) suggestComparison(text);
    const lt = findLiveTerm();
    const isBusyNow = !!(lt && termStateOf(lt) === 'busy');
    const intent = window.HUB_UX?.detectComposerIntent?.(text, isBusyNow);
    if (replyRow && replyRow.dataset.intent !== (intent?.cls || '')) {
      replyRow.dataset.intent = intent?.cls || '';
      replyRow.classList.remove('intent-claude', 'intent-codex', 'intent-agy', 'intent-slash', 'intent-busy');
      if (intent?.cls) replyRow.classList.add(intent.cls);
    }
    if (smartChipsEl && !smartChipsEl.hidden && repIn.value.trim()) smartChipsEl.hidden = true;
    if (pasteHintEl && !pasteHintEl.hidden && !repIn.value.trim()) pasteHintEl.hidden = true;
  };
  let fitRaf = 0;
  function saveSidebarDraft() {
    clearTimeout(draftSaveTimer);
    draftSaveTimer = null;
    const drafts = window.HUB_UX?.drafts;
    if (!repIn.isConnected || !drafts) return;
    const value = requestDraft();
    // A held message already belongs to its outbox. Do not save it as an unrelated draft.
    if (restoredSend?.heldId && value === restoredSend.typed) return;
    if (lastSidebarDraft === value) return;
    lastSidebarDraft = value;
    drafts.set(draftKey, value);
  }
  uiLifetime.signal.addEventListener('abort', () => {
    if (draftSaveTimer || fitRaf) saveSidebarDraft();
  }, {once:true});
  const nativeFit = CSS.supports('field-sizing', 'content');
  let fittedValue, fittedWidth;
  const fitRep = (fromInput = false) => {
    const width = nativeFit ? 0 : repIn.clientWidth;
    if (!nativeFit && (repIn.value !== fittedValue || width !== fittedWidth)) {
      fittedValue = repIn.value;
      fittedWidth = width;
      const scroll = repIn.scrollTop;
      repIn.style.height = 'auto';
      repIn.style.height = repIn.scrollHeight + 'px';
      repIn.scrollTop = scroll;
    }
    if (fromInput !== true) updateSendAvailability();
    syncDirectCliBar();
    syncMentionPicker();
    syncInputIntent();
    if (fromInput !== true) slash?.syncCommand();
    clearTimeout(draftSaveTimer);
    draftSaveTimer = lastSidebarDraft === requestDraft() ? null : setTimeout(saveSidebarDraft, 200);
  };
  const scheduleFitRep = () => {
    updateSendAvailability();
    if (fitRaf) return;
    fitRaf = requestAnimationFrame(() => {
      fitRaf = 0;
      if (repIn.isConnected) fitRep(true);
    });
  };
  repIn.addEventListener('input', event => {
    // An older fit timer can run before the next frame and publish an unsaved draft.
    clearTimeout(draftSaveTimer);
    draftSaveTimer = null;
    restoredSend = uneditedFallback = null;
    if (!event.isComposing) { slash?.syncCommand(); scheduleFitRep(); }
  });
  repIn.addEventListener('compositionend', scheduleFitRep);
  repIn.addEventListener('paste', (ev) => {
    const pasted = ev.clipboardData?.getData?.('text/plain') || '';
    const hint = window.HUB_UX?.detectPasteIntent?.(pasted);
    if (!pasteHintEl) return;
    const term = findLiveTerm(), cwd = term?.cwd;
    const local = t => t?.startedAt && !t.meta?.remoteRun && !t.remoteRun;
    const rows = local(term) && cwd && pasted.length <= 64000 && window.HUB_CODE?.open && /:\d|, line \d|\(\d+(?:,\d+){0,3}\)/.test(pasted)
      ? window.HUB_EDITOR_TOOLS?.errorLocations?.(pasted, cwd) : null;
    if (!hint && !rows?.length) { pasteHintEl.hidden = true; return; }
    const apply = hint ? `<button type="button" class="smart-chip" data-paste-apply>${esc(hint.label)} 적용</button>` : '';
    const locate = rows?.length ? '<button type="button" class="smart-chip" data-paste-location>오류 위치</button>' : '';
    pasteHintEl.innerHTML = apply + locate + `<button type="button" class="ghost icon-btn btn-sm" data-paste-close aria-label="닫기">${ICO.close}</button>`;
    pasteHintEl.hidden = false;
    if (locate) {
      const btn = pasteHintEl.querySelector('[data-paste-location]');
      const key = getPipelineQueueKey();
      const jump = row => {
        const live = findLiveTerm();
        if (!btn.isConnected || !local(live) || live.cwd !== cwd || key !== getPipelineQueueKey()) return;
        pasteHintEl.hidden = true;
        window.HUB_CODE.open({cwd, ...row, trace:{rows,index:rows.indexOf(row)}});
      };
      btn.onclick = () => rows.length === 1 ? jump(rows[0]) : openMoreMenu(btn, rows.map(row => ({
        label: row.file + ':' + row.line + (row.column ? ':' + row.column : ''), onClick: () => jump(row),
      })));
    }
    if (hint) pasteHintEl.querySelector('[data-paste-apply]').onclick = () => {
      if (!repIn.value.startsWith(hint.prefix)) repIn.value = `${hint.prefix}${repIn.value}`;
      pasteHintEl.hidden = true;
      fitRep();
      repIn.focus();
    };
    pasteHintEl.querySelector('[data-paste-close]').onclick = () => { pasteHintEl.hidden = true; };
    clearTimeout(pasteHintTimer);
    pasteHintTimer = setTimeout(() => { if (pasteHintEl.isConnected) pasteHintEl.hidden = true; }, 8500);
  });

  const notifySent = (targetTermId, text, submittedText, cursor) => {
    recordPendingChatMessage(chatHost, {
      termId: targetTermId ? String(targetTermId) : '',
      consolePid: activeConsolePid || null,
      text, submittedText, cursor,
    });
  };
  // Native resume can return the PTY before its first session snapshot.
  const resumeTarget = (term, sessionId) => {
    if (!sessionId || term.sessionId === sessionId) return term;
    if (term.sessionId) throw Object.assign(new Error('대화가 바뀌었습니다. 원래 세션에서 다시 보내세요.'),
      { code:'SESSION_CHANGED', delivery:'not-sent' });
    return { ...term, sessionId };
  };
  const connectOpenedTerm = async (term, alreadySent = false) => {
    const openedId = String(term.id);
    const sameLaunch = item => String(item?.id) === openedId && item.exited === null &&
      (!term.startedAt || item.startedAt === term.startedAt);
    // The launch response is authoritative even when an earlier overview is still in flight.
    const known = state.terms.find(item => String(item.id) === openedId);
    if (!alreadySent && sameLaunch(known)) term = resumeTarget(term, known.sessionId);
    if (term.startedAt && sameLaunch(term) && (!known || sameLaunch(known))) {
      if (!known) state.terms = [term, ...state.terms];
      void refreshOverview();
    } else {
      const current = await api(`/api/term/read?id=${encodeURIComponent(openedId)}&lines=1`+termScopeQuery(term.startedAt,term.sessionId),
        { signal: AbortSignal.timeout(7000) }).catch(() => null);
      if (!current?.ok || !sameLaunch(current)) {
        if (alreadySent) return term;
        throw Object.assign(new Error(current?.error || '새로 연 터미널에 연결하지 못했습니다.'), {
          delivery: 'not-sent', failedTermId: openedId,
        });
      }
      if (!alreadySent) term = resumeTarget(term, current.sessionId);
      if (!term.startedAt) term = { ...term, startedAt: current.startedAt };
      const { lines, ...live } = current;
      state.terms = [{ ...term, ...live }, ...state.terms.filter(row => String(row.id) !== openedId)];
    }
    activeTermId = openedId;
    if (chatHost) chatHost._liveChatTermId = activeTermId;
    if (barHost.isConnected) syncConn();
    return term;
  };
  const sendToTerm = async (term, text, { waitForReady = false, resendIfMissing = false, nativeCommand = null, cooperate = '', job = null, record } = {}) => {
    const { id } = term;
    const { startedAt, sessionId } = job || term;
    if (record && !job) record.destination = {id:String(id), startedAt, sessionId};
    const isPromptSlash = Boolean(nativeCommand && !nativeCommand.clearsChat && !nativeCommand.tui && (nativeCommand.takesArgs || text.trim() !== nativeCommand.command));
    const isCodexGoal = nativeCommand?.command === '/goal' &&
      (state.terms.find(t => String(t.id) === String(id))?.agent || getConfig().agent) === 'codex';
    const cursor = chatSendCursor(chatHost);
    const optimistic = job ? job.entry : (!nativeCommand || isPromptSlash) ? recordPendingChatMessage(chatHost, {
      termId: id ? String(id) : '',
      consolePid: activeConsolePid || null,
      text, submittedText: text, cursor, sending: true,
    }) : null;
    let result;
    try {
      const prepare = async () => {
        if (job?.prepareText) text = await job.prepareText();
        await (job ? job.progress : window.ChatProgress?.ready());
        return { id, text, submit: true, waitForReady, ...(cooperate && {cooperate}),
          expectedStartedAt: startedAt, ...(sessionId && {expectedSessionId:sessionId}),
          resendIfMissing, clearDraft: !job?.fromCard, nativeSlash: isCodexGoal || Boolean(nativeCommand && !isPromptSlash),
          ...(job?.mode === 'after' && {afterTurn:true}), ...(job?.mode === 'now' && {immediate:true}),
          queueIfBusy: !isCodexGoal && (!nativeCommand || isPromptSlash) };
      };
      result = job?.durable ? await offlineChat.transmit(job.durable,prepare)
        : await api('/api/term/send', {method:'POST', signal:AbortSignal.timeout(60000), body:await prepare()});
    } catch (err) {
      removePendingChatMessage(job?.host || chatHost, optimistic);
      throw err;
    }
    if (job?.durable && result.handledElsewhere) {
      job.handledElsewhere = true;
      removePendingChatMessage(job.host, optimistic);
      job.host?._triggerPoll?.();
      return;
    }
    if (!result.ok) {
      removePendingChatMessage(job?.host || chatHost, optimistic);
      throw Object.assign(new Error(result.error || '터미널 입력을 확인하지 못했습니다.'), {
        delivery: result.delivery, code: result.code, failedTermId: id,
      });
    }
    if (result.coopNote) toast(result.coopNote,5000);
    if (result.queued) {
      if (optimistic && result.queueId) {
        optimistic.sending = false;
        optimistic.queueId = result.queueId;
        paintChatPending(job?.host || chatHost);
        (job?.host || chatHost)?._triggerPoll?.();
      } else removePendingChatMessage(job?.host || chatHost, optimistic);
      if (!optimistic || cooperate) toast(cooperate?'협업 검토도 예약했습니다. 기본 요청이 접수되면 시작합니다.':'전송 대기열에 추가했습니다.');
      void refreshOverview().then(syncConn);
      return result;
    }
    if (optimistic) {
      optimistic.sending = false;
      if (result.submittedText) optimistic.submittedText = result.submittedText;
      if (result.promptDigest) optimistic.promptDigest = result.promptDigest;
      (job?.host || chatHost)?._triggerPoll?.();
    }
    if (nativeCommand?.clearsChat && barHost.isConnected) toast('새 대화 시작 명령을 전달했습니다. (/clear)');
    if (nativeCommand?.tui && barHost.isConnected) {
      const term = findLiveTerm();
      if (term) {
        window.ACH_DOCK?.saveDockOpen('term', ['term', 'chat']);
        openResumedTerm(term, { kind: term.agent, resume: resolveTermSessionId(term) }, 'split');
      }
    }
    return result;
  };

  const launchWithConfig = async (options = {}) => {
    if (!historyOnly()) return launch(options);
    const key = sid;
    if (historyLaunches.has(key)) {
      if (!options.record?.text) return;
      throw Object.assign(new Error('세션을 여는 중입니다. 입력은 유지됩니다.'), {delivery:'not-sent'});
    }
    const button = $('#btnResume');
    historyLaunches.add(key);
    if (button) button.disabled = true;
    try { return await launch(options); }
    finally {
      historyLaunches.delete(key);
      if (button?.isConnected) button.disabled = false;
    }
  };
  const launch = async ({ openTerm = false, record }) => {
    const pendingText = record?.text || '';
    if (!pendingText && pendingAccount() && !await awaitAccount()) return;
    const choiceError = checkLaunchChoice();
    if (choiceError) throw Object.assign(new Error(choiceError), { delivery: 'not-sent' });
    const cursor = { sentAt: Date.now(), minIndex: 0 };
    const cfg = getConfig();
    if (cfg.agent === 'local') {
      if (!localReady()) throw new Error('로컬 LLM 서버, 모델, 추론 성능을 확인하세요.');
      const term = findLiveTerm() || state.terms.find(item => String(item.id) === activeTermId);
      const sessionId = resolveTermSessionId(term) || sid;
      const settings = { serverId: cfg.account, account: cfg.model, effort: cfg.effort };
      const chat = sessionId
        ? await api('/api/chat/handoff', { method: 'POST', requireOk: true, body: {
          target: 'api', sessionId, termId: term?.id, serverId: cfg.account, model: cfg.model, effort: cfg.effort,
        } })
        : await structuredPost({ action: 'create', agent: 'local', cwd: term?.cwd || cwd, ...settings });
      localRunPreference(settings);
      const draft = !pendingText && requestDraft().trim();
      if (draft) window.savePromptDraft(chat.id, draft);
      if (pendingText) {
        const current = await structuredGet({ id: chat.id }).catch(error => {
          throw Object.assign(error, { delivery: 'not-sent' });
        });
        try {
          await structuredPost({ action: 'send', id: chat.id, revision: current.revision, settingsRevision: chat.settingsRevision || 0, text: pendingText });
        } catch (error) {
          throw Object.assign(error, { delivery: error.status >= 400 && error.status < 500 ? 'not-sent' : 'unconfirmed' });
        }
      }
      void refreshOverview();
      if (barHost.isConnected) await select({ kind: 'structured', id: chat.id });
      return chat;
    }
    const rememberChoice = () => {
      if (userEditedSettings && ['claude','codex','agy'].includes(cfg.agent) && typeof saveAccountPref === 'function') saveAccountPref({...cfg,cli:cfg.agent});
      else if (typeof saveCliDefaults === 'function') saveCliDefaults(cfg.agent, { account: cfg.account, model: cfg.model, effort: cfg.effort });
    };
    const lt = findLiveTerm();
    const lastTerm = state.terms.find(t => String(t.id) === activeTermId);
    const resume = sid || resolveTermSessionId(lastTerm);
    const isIdeOnly = !!(resume && recentSession(resume)?.ideOnly);
    const ltFastOnly = lt && cfg.agent === 'codex' && !pendingText && cfg.agent === (lt.agent || baseAgent) && (cfg.account === (lt.account?.id || baselineAccId || '__cli__:codex') || (cfg.account === '__cli__:codex' && !lt.account?.id)) && cfg.model === (lt.model || '') && cfg.effort === (lt.effort || '') && (cfg.serviceTier === 'fast') !== (lt.serviceTier === 'fast');
    if (ltFastOnly && lt.exited === null && !lt.busy) {
      const r = await sendTerminalAction('/api/term/send', { id: lt.id, expectedStartedAt: lt.startedAt, expectedSessionId: lt.sessionId || undefined, text: cfg.serviceTier === 'fast' ? '/fast on' : '/fast off', submit: true, nativeSlash: true });
      if (r?.error) throw new Error(r.error); lt.serviceTier = cfg.serviceTier === 'fast' ? 'fast' : 'default';
      lastSyncedTermSig = termSigOf(lt); rememberChoice(); syncApplyBtn(); if (!pendingText) toast(`Codex Fast ${cfg.serviceTier === 'fast' ? 'ON' : 'OFF'}`); return lt;
    }
    const needsSwitch = !!lt || cfg.agent !== baseAgent || isIdeOnly
      || (cfg.agent !== 'codex' && !!cfg.account && !cfg.account.startsWith('__cli__:'));
    if (needsSwitch) {
      const isCrossPlatform = cfg.agent !== (lt?.agent || baseAgent) || isIdeOnly;
      const payload = { sessionId: resume || undefined, termId: lt?.id || undefined, account: cfg.account || `__cli__:${cfg.agent}`, requestedAgent: cfg.agent, model: cfg.model, effort: cfg.effort, ...(cfg.agent === 'codex' && cfg.serviceTier ? { serviceTier: cfg.serviceTier } : {}),
        cont: false,
        ...(isCrossPlatform && pendingText ? { followUp: pendingText, verifyFollowUp: true } : {}),
        skip: true,
        openMode: 'dashboard',
      };
      const res = await runSwitchRequest(payload);
      if (res?.restored && res.term?.id) {
        activeTermId = String(res.term.id);
        if (chatHost) chatHost._liveChatTermId = activeTermId;
        void refreshOverview();
      }
      if (!res?.ok) throw Object.assign(new Error(res?.error || '설정 변경 적용에 실패했습니다'),
        { delivery: payload.followUp ? res?.delivery : 'not-sent', code: res?.code, failedTermId: res?.restored ? undefined : res?.term?.id });
      if (res.term) {
        if (!isCrossPlatform && !res.crossPlatform && !res.followUpSubmitted)
          res.term = resumeTarget(res.term, resume);
        rememberChoice();
        baselineAccId = cfg.account;
        userEditedSettings = false;
        lastSyncedTermSig = termSigOf(res.term);
        if (prefKey) chatLaunchPrefs.set(prefKey, cfg);
      }
      if (res.term?.id) res.term = await connectOpenedTerm(res.term, res.followUpSubmitted);
      else await refreshOverview();
      if (pendingText && !res.term?.id) throw Object.assign(new Error('터미널을 열 수 없습니다.'),
        { delivery: payload.followUp ? undefined : 'not-sent' });
      if (pendingText && res.term?.id) {
        if (res.deliveryError) throw Object.assign(new Error(res.deliveryError), {
          code: res.code, delivery: res.delivery, failedTermId: res.term.id,
        });
        if (!res.followUpSubmitted) await sendToTerm(res.term, pendingText, { waitForReady: true, record });
        else notifySent(res.term.id, pendingText, res.submittedText, cursor);
      }
      if (res.term) {
        if (barHost.isConnected && openTerm) {
          window.ACH_DOCK?.saveDockOpen('term', ['term', 'chat']);
          openResumedTerm(res.term, { kind: cfg.agent, resume: res.crossPlatform ? undefined : sid }, openTerm ? 'split' : undefined);
        } else {
          syncConn();
          candidateTask = loadCandidates();
        }
      }
      const meDesc = [providerName(cfg.agent), cfg.model || '', cfg.effort || ''].filter(Boolean).join(' · ');
      const handoffNote = res.handoffFile ? ` (맥락 파일 전달)` : '';
      if (!pendingText) toast(`${meDesc} 설정으로 세션을 연결했습니다${handoffNote}`);
      return res.term;
    }

    const body = {
      kind: cfg.agent,
      ...(resume ? { resume } : {}),
      cwd,
      ...(cfg.agent === 'codex' && resume ? { recoverMissingSource: true, recoverFollowUp: pendingText || undefined,
        failedTermId: lastTerm?.exited != null ? lastTerm.id : undefined } : {}),
      ...(cfg.agent === 'codex' && cfg.account && !cfg.account.startsWith('__cli__:') ? { account: cfg.account } : {}),
      ...(cfg.model ? { model: cfg.model } : {}),
      ...(cfg.effort ? { effort: cfg.effort } : {}),
      ...(cfg.agent === 'codex' && cfg.serviceTier ? { serviceTier: cfg.serviceTier } : {}),
      ...(cfg.agent === 'claude' ? { skipPermissions: true, fork: !!liveDesktop } : {}),
    };
    let t = await api('/api/term/new', { method: 'POST', body });
    if (t.error || !t.id) throw Object.assign(new Error(t.error || '터미널을 열 수 없습니다.'), {
      delivery: body.recoverFollowUp ? t.delivery : 'not-sent', code: t.code, failedTermId: t.term?.id,
    });
    if (!t.recovered && !body.fork && (body.kind !== 'agy' || t.existing)) t = resumeTarget(t, resume);
    rememberChoice();
    t = await connectOpenedTerm(t, t.recovered);
    if (prefKey) chatLaunchPrefs.set(prefKey, cfg);
    if (t.recovered) {
      if (pendingText) notifySent(t.id, pendingText, t.submittedText, cursor);
      if (barHost.isConnected) openResumedTerm(t, { kind: 'codex' }, pendingText ? 'chat' : 'split');
      return t;
    }
    if (pendingText) {
      await sendToTerm(t, pendingText, { waitForReady: true, record });
    }
    if (openTerm && barHost.isConnected) {
      window.ACH_DOCK?.saveDockOpen('term', ['term', 'chat']);
      openResumedTerm(t, body, 'split');
    } else if (pendingText && barHost.isConnected && (!resume || (t.sessionId && t.sessionId !== sid))) {
      openResumedTerm(t, body, 'chat');
    } else {
      syncConn();
    }
    return t;
  };

  barHost._getLaunchConfig = getConfig;
  barHost._launchResume = async (openWithChat = true) => {
    if (sendingReply || applyBtn.disabled || accountWait) return;
    try { await launchWithConfig({ openTerm: openWithChat }); }
    catch (er) { toast(er.message, 6000, 'danger'); }
  };

  applyBtn.onclick = async () => {
    cancelSettings.disabled = applyBtn.disabled = true;
    const prevTxt = applyBtn.textContent;
    applyBtn.textContent = '적용 중…';
    try {
      const result = await launchWithConfig({ openTerm: state.sel.kind === 'term' });
      if (result && barHost.isConnected) hideSettings();
    } catch (er) {
      toast(er.message, 6000, 'danger');
    } finally {
      if (applyBtn.isConnected) {
        cancelSettings.disabled = applyBtn.disabled = false;
        applyBtn.textContent = prevTxt;
        syncApplyBtn();
      }
    }
  };

  function updateSendAvailability() {
    const reason = attachmentsFailed ? failedAttachmentHint :
      attachmentsLoading || loadingSessionRefs.size ? '첨부 파일을 준비 중입니다.' :
      !requestDraft().trim() && !attachmentReady ? '메시지를 입력하거나 파일을 첨부하세요.' : '';
    const disabled = String(Boolean(reason));
    if (repBtn.getAttribute('aria-disabled') !== disabled) repBtn.setAttribute('aria-disabled', disabled);
    if (chatOutboxes.has(recoveryKey) && !reason) {
      if (!repBtn.disabled && repBtn.getAttribute('aria-label') === '전송 대기열에 추가') return;
      repBtn.disabled = false;
      repBtn.classList.remove('is-sending');
      repBtn.querySelector('.typing-dots')?.remove();
      repBtn.title = '순서대로 자동 전송 (Enter)';
      repBtn.setAttribute('aria-label', '전송 대기열에 추가');
      return;
    }
    resumeHint();
    const title = reason || (getActivePipelineLock() ? '완료 후 자동 전송 대기열에 추가 (Enter)' : historyOnly() ? '이어서 보내기 (Enter)' : '대화 전송 (Enter)');
    if (repBtn.title !== title) repBtn.title = title;
  }
  const stripEl = $('[data-chat-atts]', barHost);
  const onAttachments = (ready, loading, failed) => {
    attachmentReady = ready;
    attachmentsLoading = loading;
    attachmentsFailed = failed;
    updateSendAvailability();
  };
  let chatAttCtl = createAttachmentStrip(stripEl, cwd, onAttachments);
  updateSendAvailability();
  const addReview = (text, attachment) => {
    const paths = Array.isArray(attachment) ? attachment : attachment ? [attachment] : [];
    const attached = new Set(chatAttCtl.snapshot().map(item => item.path));
    chatAttCtl.addPaths([...new Set(paths)].filter(p => !attached.has(p)));
    if (text) repIn.value = [repIn.value, text].filter(Boolean).join('\n\n');
    fitRep();
    repIn.focus();
  };
  barHost._stageChatDraft = addReview;
  barHost._noteGroup = () => {
    const term = findLiveTerm();
    return sessionGroupForEntry({ kind:'term', item:{
      id:term?.id || activeTermId, sessionId:term?.sessionId || sid, windowParent:term?.windowParent
    } });
  };
  const captureScreenReview = async () => {
    try {
      await openScreenReview((text, attachment) => {
        if (barHost.isConnected) addReview(text, attachment);
      });
    } catch (error) { if (error.name !== 'NotAllowedError') toast(error.message, 6000, 'danger'); }
  };
  window.placeChatTools?.(barHost);
  const toolsBtn = $('[data-chat-tools]', barHost);
  let selectedText = '';
  const getSelectedText = () => {
    const range = window.getSelection();
    return range?.anchorNode && $('#view')?.contains(range.anchorNode) ? range.toString().trim().slice(0, 4000) : '';
  };
  async function startIndependent(liveTermNow) {
    if (!await confirmHubMessage('현재 브랜치의 마지막 커밋에서 별도 작업 폴더와 세션을 만들까요? 저장소의 미커밋 변경은 포함되지 않습니다.')) return;
    try {
      if (!state.features?.sessionIsolation) throw Error('Hub 서버를 업데이트하고 새로고침한 뒤 독립 작업을 시작하세요.');
      const request = { kind:liveTermNow.agent, isolateWorktree:true, account:liveTermNow.account?.id,
        isolateFrom:{term:liveTermNow.id, startedAt:liveTermNow.startedAt},
        model:liveTermNow.model, effort:liveTermNow.effort };
      const t = await api('/api/term/new', { method:'POST', body:request, requireOk:true });
      if (!t.id) throw Error(t.error || '새 세션을 연결하지 못했습니다.');
      await refreshOverview();
      openResumedTerm(t, request, 'chat');
      toast(t.isolatedBranch ? t.isolatedBranch + '에서 시작했습니다.' : '독립 작업 세션에 연결했습니다.');
    } catch (error) { toast(error.message, 6000, 'danger'); }
  }
  toolsBtn.onpointerdown = () => { selectedText = getSelectedText(); };
  const modeButton = $('[data-delivery-mode]', barHost);
  let delivery;
  function setDelivery(term, mode) {
    delivery = mode && { mode, id:String(term.id), startedAt:term.startedAt };
    modeButton.hidden = !mode;
    modeButton.textContent = mode ? (mode === 'after' ? '작업 완료 후 실행' : '현재 작업에 반영') + ' ×' : '';
    repIn.focus();
  }
  modeButton.onclick = () => setDelivery();
  toolsBtn.onclick = () => {
    const selection = selectedText || getSelectedText();
    selectedText = '';
    const term = findLiveTerm();
    const id = term?.id || activeTermId;
    const trace = text => addReview(text, '');
    const mobile = toolsBtn.closest('.chat-reply-in');
    const coop = $('[data-cooperate]', barHost);
    const noteGroup = barHost._noteGroup();
    const mic = $('[data-chat-mic]', barHost);
    const recent=chatHost?._recentWork?.();
    const outbox=chatOutboxes.get(recoveryKey);
    const items = [
      recent?.length && {label:'최근 작업 요약',icon:ICO.list,onClick:()=>openMoreMenu(toolsBtn,recent)},
      outbox?.length && {quick:true,label:(offlineChat.disconnected()?'연결 후 자동 전송':'전송 대기')+' · '+outbox.length,
        onClick:()=>openMoreMenu(toolsBtn,outbox.map(({entry})=>({
          label:[entry.queueLabel, String(entry.typed||entry.text||'').slice(0,50)].filter(Boolean).join(' · '),
          onClick:()=>chatHost?.querySelector('.chat-bottom-float button')?.click()
        })))},
      mic && !mic.hidden && !mic.getClientRects().length && {label:mic.getAttribute('aria-label'),onClick:()=>mic.click()},
      noteGroup && { quick:true, label: '그룹 위키', icon: ICO.list, onClick: () => openGroupWiki(noteGroup.id) },
      {quick:true,label:'공용 LLM 위키',icon:ICO.file,onClick:()=>openSharedLibrary({stage:text=>{
        if(!barHost.isConnected||!repIn.isConnected){toast('원래 채팅을 다시 열어 주세요.');return false}
        barHost._stageChatDraft(text,'');
      }})},
      mobile && { quick:true, label:settingsBtn.getAttribute('aria-expanded') === 'true' ? '실행 설정 닫기' : '실행 설정',
        icon:ICO.settings, onClick:()=>settingsBtn.click() },
      mobile && coop && !coop.hidden && { quick:true, label:'AI 협업', onClick:()=>openMoreMenu(toolsBtn,
        Array.from(coop.options, option => ({
          label:option.textContent, checked:option.selected, disabled:option.disabled,
          onClick:()=>{ coop.value=option.value; coop.dispatchEvent(new Event('change',{bubbles:true})); }
        }))) },
      ...(term?.supportsAfterTurn && !term.projectTask && term.status==='busy' ? [
        {label:'작업 완료 후 실행',onClick:()=>setDelivery(term,'after')}
      ] : []),
      ...(term?.agent==='codex' && !term.projectTask && (term.turnActive || term.status==='busy') ? term.supportsFollowup ? [
        { heading:'다음 요청 전송 방식' },
        { label:'현재 작업에 반영', onClick:()=>setDelivery(term,'now') },
        { label:'작업 완료 후 실행', onClick:()=>setDelivery(term,'after') }
      ] : [{ label:'전송 방식 · 서버 업데이트 필요', onClick:()=>toast('허브 대시보드를 재시작하면 새 전송 방식을 사용할 수 있습니다.') }] : []),
      ...(window.chatNavigation?.(chatHost,term)||[]),
      selection && { label: '선택한 텍스트 첨부', icon: ICO.clip, onClick: () =>
        addReview(selection.split('\n').map(line => '> ' + line).join('\n'), '') },
      id && { quick:true, label: term ? '터미널 조작' : '전송 원인 추적', icon: ICO.terminal,
        onClick: () => openChatTerminalControls(term, String(id), trace, !term,
          {startedAt:term?.startedAt,sessionId:term?.sessionId || historySid || undefined}) },
      navigator.mediaDevices?.getDisplayMedia && { label: '화면 영역 첨부', icon: ICO.monitor, onClick: captureScreenReview },
      canPreview(term) && { label: '새 화면 실행 및 검증', icon: ICO.play,
        onClick: () => openPreviewLab({term:term.id, startedAt:term.startedAt}) },
      (term?.cwd || cwd) && !term?.remoteRun && { label:'작업 폴더 백업', icon:ICO.folder, onClick:()=>openSessionWorkspaceTool(term?.cwd || cwd) },
      (term?.cwd || cwd) && !term?.remoteRun && { label:'변경 사항 교차 리뷰', icon:ICO.check, onClick:()=>openSessionWorkspaceTool(term?.cwd || cwd,'review') },
      canPreview(term) && { label:'독립 브랜치에서 새 작업', icon:ICO.branch, onClick:()=>startIndependent(term) },
      canPreview(term) && { label:'여러 에이전트로 비교', icon:ICO.layers, onClick:()=>openProjectCandidates(null,null,{term:term.id,startedAt:term.startedAt},requestDraft().trim(),comparisonSent) },
      sessionScope(term, sid) && { label: checklistLabel(sessionScope(term, sid)), icon: ICO.check, onClick: () => openSessionChecklist(sessionScope(term, sid)) },
    ].filter(Boolean);
    if (!items.length) items.push({ label: '프롬프트 스니펫', onClick: () =>
      openSlashSnippetsDrawer('', text => addReview(text, ''), repIn.value) });
    if (!mobile || items.length <= 4) return openMoreMenu(toolsBtn, items);
    const quick = items.filter(item => item.quick);
    const more = items.filter(item => !item.quick);
    const showQuick = () => openMoreMenu(toolsBtn, [
      ...quick, {label:'더 보기', icon:ICO.more, onClick:showMore}
    ]);
    const showMore = () => openMoreMenu(toolsBtn, [
      {label:'뒤로 가기', icon:ICO.chevLeft, onClick:showQuick}, {divider:true}, ...more
    ]);
    showQuick();
  };
  const quoteBar = $('[data-chat-quote]', barHost);
  const quoteTxtEl = $('[data-chat-quote-txt]', barHost);
  let quotedMsg = null;
  const syncQuote = window.messageQuote.controls(quoteBar, quoteTxtEl, repIn);
  const setQuotedMsg = (info, focus = true) => {
    quotedMsg = info?.text ? (typeof info.truncated === 'boolean' ? info : { ...info, ...window.messageQuote.normalize(info.text) }) : null;
    if (!quoteBar || !quoteTxtEl) return;
    if (!quotedMsg) {
      quoteBar.hidden = true;
      quoteTxtEl.textContent = '';
      quoteTxtEl.title = '';
      return;
    }
    const preview = String(quotedMsg.text).replace(/\s+/g, ' ').trim().slice(0, 90);
    quoteTxtEl.textContent = `#${quotedMsg.index} ${quotedMsg.author || ''} 참조 · ${quotedMsg.truncated ? '2,400자까지 전송 · ' : ''}“${preview}”`;
    quoteTxtEl.title = quotedMsg.text;
    syncQuote();
    quoteBar.hidden = false;
    if (focus) repIn?.focus();
  };
  barHost._setQuote = setQuotedMsg;
  quoteTxtEl.onclick = () => { if (quotedMsg) void chatHost?._jumpToIndex?.(quotedMsg.index - 1); };
  $('[data-chat-quote-clear]', barHost)?.addEventListener('click', () => setQuotedMsg(null));
  const dropZone = barHost.closest('.chat-shell') || barHost;
  barHost._addSessionReference = async ref => {
    const key = ref.sessionId || `term:${ref.termId}`;
    const refs = loadingSessionRefs, strip = chatAttCtl;
    if (refs.has(key)) return;
    refs.add(key);
    updateSendAvailability();
    try {
      const result = await api('/api/session/reference', { method: 'POST', body: ref, requireOk: true });
      refs.delete(key);
      if (result.path && !strip.snapshot().some(item => item.path === result.path)) {
        strip.addPaths([{ path: result.path, name: result.title }]);
      }
      if (strip === chatAttCtl && barHost.isConnected) repIn.focus({ preventScroll: true });
    } catch (error) {
      if (strip === chatAttCtl && barHost.isConnected) toast(error.message, 6000, 'danger', {
        label: '다시 시도', onClick: () => strip === chatAttCtl && barHost.isConnected && barHost._addSessionReference(ref),
      });
    } finally {
      refs.delete(key);
      if (barHost.isConnected) updateSendAvailability();
    }
  };
  attachFileInput(dropZone, null, cwd, { onFiles: (...args) => chatAttCtl.addFiles(...args), onPaths: (...args) => chatAttCtl.addPaths(...args) });
  bindFilePick(barHost, null, cwd, { onFiles: (fl, it) => chatAttCtl.addFiles(fl, it) });

  let sendingReply = false;
  if (consoleLink) {
    consoleLink.onChange = () => {
      const locked = !consoleLink.canSend();
      if (repIn.readOnly !== locked) {
        repIn.readOnly = locked;
        repBtn.disabled = locked || sendingReply;
        syncConn();
      }
    };
    consoleLink.onChange();
  }
  const showSendError = () => {
    const record = chatSendRecovery.get(recoveryKey);
    sendError.hidden = !record?.error;
    const held = record?.error && chatOutboxes.get(recoveryKey)?.some(item => item.entry.waiting);
    $('[data-chat-dismiss]', barHost).textContent = held ? '건너뛰기' : '닫기';
    const changed = record?.error && changedSession(record);
    const sample = record?.typed?.slice(0, 36);
    sendNote.textContent = changed ? '이전 세션의 자동 전송을 보류했습니다. 원래 세션에서 확인하세요.' : record?.error ? `${record.uncertain ? '전달 여부 확인 필요' : '전송 실패'} · ${record.error}${sample ? ` · “${sample}”` : ''}${held ? ' · 다음 메시지 보류' : ''}` : '';
    $('[data-chat-retry]', barHost).hidden = !!changed;
    $('[data-chat-retry]', barHost).disabled = Boolean(record?.sending);
    const check = $('[data-chat-check-draft]', barHost);
    const target = record?.failedTermId || activeTermId;
    check.hidden = changed || !target || !/CLI 입력창/.test(record?.error || '');
    check.onclick = () => select({ kind: 'term', id: String(target) }, IS_MOBILE ? 'screen' : 'split');
  };
  const recovered = chatSendRecovery.get(recoveryKey);
  function changedSession(record){
    if (record?.consoleTarget) return !consoleAddressCurrent(record.consoleTarget) ||
      record.consoleTarget.pid !== activeConsolePid || !!findLiveTerm();
    const target=record?.destination;
    if(!target)return false;
    const term=findLiveTerm();
    if(record.heldId)return !offlineChat.resume(record,term);
    if(record.saveFailed && !offlineChat.matches(target))return true;
    return target.id!==String(term?.id) || target.startedAt!==term?.startedAt ||
      Boolean(target.sessionId && target.sessionId!==term?.sessionId);
  }
  function restoreSendDraft(record) {
    if (changedSession(record) || record.areaReview || quotedMsg || loadingSessionRefs.size || chatAttCtl.hasItems()) return;
    if (requestDraft().trim()) {
      // Older versions also saved a failed send as a sidebar draft before the outbox loaded.
      if (record.heldId && uneditedFallback === record.typed && requestDraft() === uneditedFallback) restoredSend = record;
      return;
    }
    repIn.value = record.typed;
    chatAttCtl.addPaths(record.attachments);
    setQuotedMsg(record.quote, false);
    restoredSend = record;
    fitRep();
    showSendError();
  }
  if (pendingReviewDraft?.kind === state.sel.kind && pendingReviewDraft.id === String(state.sel.id)) {
    const draft = pendingReviewDraft;
    pendingReviewDraft = null;
    if (draft.target?.startedAt && !artifactTermFor(draft.target)) toast(artifactTargetChanged().message);
    else addReview(draft.text, draft.attachment);
  }
  function matchesRestoredDraft(record) {
    return restoredSend === record && !attachmentsLoading && !attachmentsFailed && !loadingSessionRefs.size &&
      requestDraft() === record.typed && quotedMsg === (record.quote ?? null) &&
      JSON.stringify(chatAttCtl.snapshot().map(item => item.path)) === JSON.stringify(record.attachments.map(item => item.path));
  }
  function clearRestoredDraft(record) {
    if (!matchesRestoredDraft(record)) return;
    if (record.heldId) {
      // Only this automatic copy belongs to the outbox. Another tab may have saved a newer draft.
      commandDraft = [];
      repIn.value = '';
      const drafts = window.HUB_UX?.drafts;
      if (drafts?.get?.(draftKey) === record.typed) drafts.clear(draftKey);
    } else clearRequestDraft();
    // Rehydrating a failed draft assigns fresh chip IDs. Only clear the matched copy.
    chatAttCtl.clear();
    setQuotedMsg(null);
    restoredSend = null;
    fitRep();
  }
  // Keep files and quotes in the tab's bounded chat cache, never in localStorage.
  function parkDraftParts() {
    const keep = quotedMsg || chatAttCtl.hasItems() || loadingSessionRefs.size;
    chatAttCtl.mount(null, null);
    if (keep && !(restoredSend && matchesRestoredDraft(restoredSend))) {
      ChatFeed.remember('parts:'+draftKey, { strip:chatAttCtl, quote:quotedMsg, refs:loadingSessionRefs });
    }
  }
  function restoreDraftParts() {
    const parts = ChatFeed.position('parts:'+draftKey);
    if (!parts) return;
    ChatFeed.remember('parts:'+draftKey, null);
    loadingSessionRefs = parts.refs;
    chatAttCtl = parts.strip;
    chatAttCtl.mount(stripEl, onAttachments);
    setQuotedMsg(parts.quote, false);
  }
  function resetComposerDraft() {
    parkDraftParts();
    restoredSend = null;
    commandDraft = [];
    repIn.value = '';
    setQuotedMsg(null);
    chatAttCtl = createAttachmentStrip(stripEl, cwd, onAttachments);
    loadingSessionRefs = new Set();
    attachmentsFailed = attachmentsLoading = attachmentReady = false;
    delivery = undefined;
    modeButton.hidden = true;
    const picker = $('[data-cooperate]',barHost);
    if (picker) picker.value = '';
    if (pasteHintEl) pasteHintEl.hidden = true;
    closeMention();
    slash?.close();
  }
  barHost._syncSendTarget = () => {
    const record = chatSendRecovery.get(recoveryKey);
    if (record?.error && changedSession(record)) clearRestoredDraft(record);
    const term = findLiveTerm();
    if (term && !term.restoring && activeTermId === String(term.id)) {
      const replaced = draftStartedAt && term.startedAt && draftStartedAt !== term.startedAt;
      draftStartedAt = term.startedAt || draftStartedAt;
      const key = term.sessionId || (replaced && termDraftKey(term.id));
      if (key && key !== draftKey) {
        saveSidebarDraft();
        const oldKey = draftKey, oldHistory = repHist;
        const provisional = !replaced && oldKey === termDraftKey(term.id);
        if (provisional) {
          const pending = chatPipelineQueues.get(oldKey);
          const destination = getPipelineQueueKey();
          if (pending?.length && !chatPipelineQueues.has(destination)) {
            chatPipelineQueues.set(destination, pending);
            chatPipelineQueues.delete(oldKey);
          }
        }
        const drafts = window.HUB_UX?.drafts;
        const draft = requestDraft();
        const adopt = provisional && !restoredSend && !drafts?.get?.(key) && !ChatFeed.position('parts:'+key);
        if (!adopt) resetComposerDraft();
        sid = term.sessionId || null;
        prefKey = sid || `term:${activeTermId}`;
        draftKey = key;
        repHist = bindHistory(key);
        if (adopt && draft && repHist?.saveDraftIfEmpty?.()) {
          lastSidebarDraft = draft;
          drafts?.set?.(key, draft);
          if (oldHistory?.clearDraft?.()) drafts?.clear?.(oldKey, draft);
        }
        if (!adopt) restoreDraftParts();
        slash?.syncCommand(true);
        fitRep();
        syncPipelineLock();
      }
    }
    if (record?.error) {
      restoreSendDraft(record);
      showSendError();
    }
    if (chatHost?._liveChatHints?.length) paintChatPending(chatHost);
  };
  barHost._restoreFailedSend = (key, record) => {
    if (key !== recoveryKey) return;
    if (record) restoreSendDraft(record);
    showSendError();
  };
  barHost._clearFailedSend = (key, record, clearDraft) => {
    if (key !== recoveryKey) return;
    if (clearDraft) clearRestoredDraft(record);
    restoredSend = null;
    showSendError();
    updateSendAvailability();
  };
  if (chatHost) chatHost._confirmChatSend = (messages, base, claimed) => {
    const record = chatSendRecovery.get(recoveryKey);
    if (!record?.text || record.confirmed || changedSession(record) ||
        !(record.sending || (record.error && record.uncertain))) return;
    const active = record.sending && record.destination && chatOutboxes.get(recoveryKey)?.[0]?.entry;
    if (active) {
      record.minIndex = active.minIndex;
      if (!active.confirmed) return;
    } else {
      const agy = getConfig().agent === 'agy';
      const start = record.minIndex;
      const found = messages.some((message, i) => {
        const row = base + i;
        if (!matchesChatRecord(record, message, row, agy)) return false;
        if (!record.destination || (!claimed.has(row) && !record.priorEchoes)) return true;
        if (record.priorEchoes) record.priorEchoes--;
        record.minIndex = row + 1;
        return false;
      });
      if (!found) {
        if (record.error && start !== record.minIndex) chatSendRecovery.set(recoveryKey, record);
        return;
      }
    }
    record.confirmed = true;
    if (!record.sending && record.heldId) void offlineChat.forget({deliveryId:record.heldId});
    resolveChatHold(recoveryKey,record);
  };
  $('[data-chat-dismiss]', barHost).onclick = async () => {
    const record=chatSendRecovery.get(recoveryKey);
    if (!record || record.sending) return;
    const skip = (record.heldId || record.saveFailed) && chatOutboxes.get(recoveryKey)?.some(item=>item.entry.waiting);
    if (record.heldId) {
      record.sending=true;
      showSendError();
      const removed=await offlineChat.forget({deliveryId:record.heldId});
      record.sending=false;
      if (!removed) return showSendError();
    }
    resolveChatHold(recoveryKey,record,!!skip);
  };
  $('[data-chat-retry]', barHost).onclick = () => sendReply(true);
  const launchChanged = existing => {
    const cfg = getConfig();
    const ltAgent = existing.agent || baseAgent;
    const ltAcc = existing.account?.id || baselineAccId || `__cli__:${ltAgent}`;
    return cfg.agent !== ltAgent || userEditedSettings && (
      cfg.model !== (existing.model || '')
      || cfg.effort !== (existing.effort || '')
      || (cfg.account !== ltAcc && !(cfg.account === `__cli__:${ltAgent}` && !existing.account?.id))
    );
  };
  let resolvingArtifact = false;
  const goalTarget = () => {
    const term = findLiveTerm();
    return JSON.stringify([term?.id, term?.startedAt, term?.sessionId || sid, activeConsolePid, getConfig()]);
  };
  const dismissGoal = () => barHost.querySelector('[data-goal-confirm]')?.remove();
  repIn.addEventListener('input', dismissGoal);
  function askClearGoal() {
    if (barHost.querySelector('[data-goal-confirm]')) return;
    const target = goalTarget();
    const panel = document.createElement('div');
    panel.className = 'chat-quote-bar';
    panel.dataset.goalConfirm = '';
    panel.setAttribute('role','group');
    panel.setAttribute('aria-label','현재 목표를 삭제할까요?');
    panel.innerHTML = `<strong>현재 목표를 삭제할까요?</strong>
      <button type="button" class="ghost btn-sm">목표 유지</button>
      <button type="button" class="danger btn-sm">목표 삭제</button>`;
    const [keep, clear] = panel.querySelectorAll('button');
    keep.onclick = () => { dismissGoal(); repIn.focus(); };
    panel.onkeydown = e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); keep.click(); }
    };
    clear.onclick = () => {
      if (!panel.isConnected) return;
      dismissGoal();
      void sendReply(false, '', null, target);
    };
    commandStatus.parentElement.before(panel);
    keep.focus({preventScroll:true});
  }
  const sendReply = async (retry = false, areaReview = '', queuedItem = null, approvedGoal = null) => {
    if(findLiveTerm()?.linkedTerm){
      syncConn();
      linkedButton.focus();
      return toast('같은 대화의 실행 터미널을 여세요.');
    }
    const previous = chatSendRecovery.get(recoveryKey);
    if (retry && previous?.consoleTarget && changedSession(previous)) return toast('대화가 바뀌었습니다. 원래 세션에서 다시 보내세요.');
    const failed = retry && previous?.destination ? previous : null;
    const cardTarget = queuedItem?.cardTarget || (failed?.fromCard && failed.destination);
    if (cardTarget) {
      if (!barHost.isConnected || !offlineChat.matches(cardTarget) || String(findLiveTerm()?.id) !== cardTarget.id)
        return toast('대화가 바뀌었습니다. 원래 세션에서 다시 보내세요.');
      if (retry) areaReview = failed.typed;
    }
    const submittedHistory = repHist;
    const started = performance.now();
    if (consoleLink && !consoleLink.canSend()) {
      const message = '외부 창을 확인할 수 없어 입력을 보류했습니다.';
      if (areaReview) throw Object.assign(new Error(message), { delivery:'not-sent' });
      return toast(message);
    }
    if (!areaReview && !retry) {
      if (!chatAttCtl.readyToSend()) return;
      if (loadingSessionRefs.size) return toast('첨부 파일을 준비하는 중입니다…');
    }
    const activeLock = getActivePipelineLock();
    const clearing = !areaReview && !retry && /^\/goal\s+clear$/i.test(requestDraft().trim()) &&
      (findLiveTerm()?.agent || getConfig().agent) === 'codex';
    if (approvedGoal && (!clearing || approvedGoal !== goalTarget() || !barHost.isConnected))
      return toast('대화가 바뀌었습니다. 원래 세션에서 다시 보내세요.');
    if (clearing) {
      if (activeLock || queuedItem) return toast('현재 전송을 마치면 이 명령을 실행할 수 있습니다.');
      if (quotedMsg || chatAttCtl.hasItems()) return toast('목표를 삭제하려면 첨부와 인용을 먼저 해제하세요.');
      if (!approvedGoal) return askClearGoal();
    }
    if (activeLock && !retry) {
      const queuedText = (areaReview || requestDraft()).trim();
      const queuedAtts = areaReview ? [] : chatAttCtl.snapshot();
      if (!queuedText && !queuedAtts.length) return;
      if (!cardTarget && chatAttCtl.isLoading()) return toast('첨부 파일을 준비하는 중입니다…');
      const items = getPipelineQueue(true);
      if (cardTarget && items.some(item => item.cardTarget && item.text === queuedText)) {
        toast('전송 대기열에 이미 추가했습니다.');
        return {queued:true};
      }
      const choice = $('[data-cooperate]',barHost);
      const cooperate = !areaReview && choice && !choice.hidden && !/^[\/@]/.test(queuedText) && choice.value;
      if (cooperate) choice.value = '';
      items.push({
        cardTarget, cooperate,
        id: `pq-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        auto:true, startedAt:findLiveTerm()?.startedAt,
        text: queuedText,
        attachments: queuedAtts.map((a) => ({ path: a.path, name: a.name })),
        quote: !areaReview && quotedMsg ? { ...quotedMsg } : null,
        at: Date.now(),
      });
      if (!areaReview) {
        clearRequestDraft();
        showRequestCommands();
        if (queuedAtts.length) chatAttCtl.discard(queuedAtts);
        if (quotedMsg) setQuotedMsg(null);
        fitRep();
      }
      renderPipelineQueue(true);
      toast('진행 중인 작업이 완료되면 자동으로 전송합니다');
      return {queued:true};
    }
    const draft = failed ? failed.typed : requestDraft().trim();
    const keepDraft = failed && !matchesRestoredDraft(failed);
    const target = findLiveTerm();
    const live = cardTarget ? target : target && !areaReview && !localSelected() && !launchChanged(target)
      && (failed || !/^[\/@]/.test(draft)) ? target : null;
    if (failed && changedSession(failed))return toast('대화가 바뀌었습니다. 원래 세션에서 다시 보내세요.');
    if (failed && (!live || String(live.id) !== failed.destination.id || live.startedAt !== failed.destination.startedAt))
      return toast('원래 터미널을 확인할 수 없습니다. 전송 대상과 실행 설정을 확인하세요.');
    if (!areaReview && offlineChat.disconnected() && (!live || retry || delivery?.mode==='now')) {
      return toast('연결 후 전송하세요. 입력은 유지됩니다.');
    }
    const outbox = chatOutboxes.get(recoveryKey);
    if (resolvingArtifact || ((outbox?.length || sendingReply || repBtn.disabled || previous?.sending) && !(live && outbox?.length))) {
      if (areaReview) throw Object.assign(new Error('메시지를 전송하는 중입니다.'), { delivery:'not-sent' });
      if (draft) toast('현재 전송을 마치면 이 명령을 실행할 수 있습니다.');
      return;
    }
    if (!retry && previous?.error && (outbox?.length || previous.heldId || previous.saveFailed)) return toast('앞선 메시지를 다시 보내거나 닫으면 대기열이 이어집니다.');
    if (!retry && outbox?.length >= 21) return toast('전송 대기 중인 메시지가 20개입니다. 현재 입력은 보관했습니다.');
    if (!cardTarget && loadingSessionRefs.size) return toast('첨부 파일을 준비하는 중입니다…');
    if (areaReview && previous?.error && !retry) {
      throw Object.assign(new Error('이전 전송 오류를 먼저 확인해 주세요.'), { delivery: 'not-sent' });
    }
    if (retry && previous?.areaReview) areaReview = previous.typed;
    if (!areaReview && previous?.areaReview) return toast('이전 전송 오류를 먼저 확인해 주세요.');
    const acceptUncertain = !!previous?.uncertain;
    if (acceptUncertain) {
      if (!await confirmHubMessage('CLI가 이미 받았을 수 있습니다. 대화를 확인한 뒤 다시 전송할까요?')) return;
      if (!barHost.isConnected || repHist !== submittedHistory || changedSession(previous)) return;
    }
    if (retry && (!previous || previous.confirmed || previous !== chatSendRecovery.get(recoveryKey))) return;
    const rawTyped = areaReview || draft;
    const preDirect = areaReview ? null : parseChatDirectRequest(rawTyped, findLiveTerm()?.agent || getConfig().agent);
    if (!failed && !preDirect && !areaReview && slash?.dispatch(requestDraft, clearRequestDraft)) return;
    if (!preDirect && !areaReview && pendingAccount() && !await awaitAccount(true)) return;
    if (approvedGoal && (!barHost.isConnected || approvedGoal !== goalTarget() || requestDraft().trim() !== draft))
      return toast('대화가 바뀌었습니다. 원래 세션에서 다시 보내세요.');
    const choiceError = !cardTarget && !preDirect && (historyLaunches.has(sid) ? '세션을 여는 중입니다. 입력은 유지됩니다.' : checkLaunchChoice());
    if (choiceError) {
      if (areaReview) throw Object.assign(new Error(choiceError), { delivery: 'not-sent' });
      accountNotice?.remove();
      accountNotice = toast(choiceError, 5000, 'danger');
      return;
    }
    if (!areaReview) slash?.close();
    const typed = rawTyped;
    const direct = preDirect;
    if (direct?.invalid || (retry && direct?.compare && /^[@/](?:compare|비교)(?:\s|$)/i.test(typed))) {
      return toast(direct?.hint || '형식: /compare @claude @codex 질문 (서로 다른 CLI 2개)');
    }
    if (['after', 'before-after'].includes(direct?.pipeline) && direct.explicitAfter === 'api' && !window.__hubDelegationConfig?.afterApi?.length) {
      return toast('설정에서 /after API 검토 모델을 먼저 선택하세요.', 4000, 'danger');
    }
    async function scheduleReview(termId,expectedStartedAt,sessionId,agents,question) {
      if (!offlineChat.matches({id:termId,startedAt:expectedStartedAt,sessionId}))
        throw new Error('대화가 바뀌었습니다. 원래 세션에서 다시 보내세요.');
      const result = await api('/api/delegation/after', {
        method:'POST', requireOk:true, signal:AbortSignal.timeout(45000),
        body:{ termId,expectedStartedAt,sessionId,cwd,agents,
          includeApi:!direct.explicitAfter || direct.explicitAfter === 'api', apiOnly:direct.explicitAfter === 'api',
          question:`방금 세션에서 완료된 작업 결과를 검토하고 문제점·개선점을 간결히 알려주세요.\n\n[원래 작업 지시]\n${question}` }
      });
      if (!result?.ok) throw new Error(result?.error || '후행 검토 예약 실패');
      return result;
    }
    if (direct?.pipeline === 'after' && !retry) {
      const targetAgents = direct.targets;
      const curTerm = findLiveTerm();
      const startedAt = curTerm?.startedAt;
      const curTermId = curTerm?.id ? String(curTerm.id) : '';
      const callSid = resolveTermSessionId(curTerm) || sid || '';
      if (!curTermId) return toast('먼저 실행 중인 터미널 세션에서 /after를 사용해 주세요.', 4000, 'danger');
      clearRequestDraft(); showRequestCommands(); fitRep();
      const originalQuote = quotedMsg;
      let delivered = false;
      const mainText = [quotedMsg && window.messageQuote.block(quotedMsg), direct.sessionQuestion || direct.question].filter(Boolean).join('\n\n');
      if (quotedMsg) setQuotedMsg(null);
      const lockKey = pipelineKey(curTermId, startedAt, callSid);
      chatPipelineLocks.set(lockKey, { kind: 'after-submitting', targets: targetAgents, startedAt: Date.now() });
      syncPipelineLock();
      const pending = chatHost ? recordPendingChatMessage(chatHost, { termId: curTermId, text: mainText, submittedText: mainText }) : null;
      try {
        const isCodexGoal = (curTerm?.agent === 'codex') && /^\/goal(?:\s|$)/i.test(mainText.trim());
        const sendRes = await sendTerminalAction('/api/term/send', { id:curTermId, expectedStartedAt:startedAt, expectedSessionId:callSid || undefined, text:mainText, submit:true, clearDraft:true, nativeSlash:isCodexGoal });
        if (pending && sendRes.promptDigest) pending.promptDigest = sendRes.promptDigest;
        delivered = true;
        submittedHistory?.sent(typed, { preserveNewerDraft: true });
        const afterRes = await scheduleReview(curTermId,startedAt,callSid,targetAgents,direct.question);
        chatPipelineLocks.delete(lockKey);
        if (afterRes?.pipeline) window.HUB_OPS?.upsertPipelineState?.(afterRes.pipeline);
        syncPipelineLock();
        void refreshOverview?.();
        toast(`작업을 전달했습니다. 완료 후 ${afterRes.pipeline?.agent || targetAgents.join(' · ')}에서 결과를 자동 검토합니다`);
      } catch (err) {
        chatPipelineLocks.delete(lockKey);
        syncPipelineLock();
        if (delivered) return toast(`작업은 전달됐지만 후행 검토 예약에 실패했습니다. ${err.message}`, 6000, 'danger');
        removePendingChatMessage(chatHost, pending);
        if (repHist === submittedHistory && !requestDraft().trim() && !quotedMsg && repIn.isConnected) {
          repIn.value = typed;
          setQuotedMsg(originalQuote);
          repIn.dispatchEvent(new Event('input', { bubbles: true }));
        }
        toast(err.message || '/after 실행 실패', 4000, 'danger');
      }
      return;
    }
    if (direct && !retry) {
      const { targets, question } = direct;
      const isFlow = targets[0] === 'gflow';
      if (chatAttCtl.isLoading()) return toast('첨부 파일을 준비하는 중입니다…');
      const flowImages = chatAttCtl.snapshot();
      if (isFlow && !flowImages.length && /\]\(<?\/?[a-z]:[\\/][^\n]*?\.(?:png|jpe?g|webp)>?\)/i.test(question)) {
        return toast('Google Flow에 보낼 이미지를 첨부하세요. 로컬 이미지 링크만으로는 전달되지 않습니다.');
      }
      const compareId = direct.compare ? `cmp-${Date.now()}-${Math.random().toString(36).slice(2, 9)}` : '';
      // fitRep clears the visible controls with the submitted draft. Capture the actual selection first.
      const chosen = directAgentShown && targets.includes(directAgentShown) && !directBar.hidden
        ? { agent:directAgentShown, account:directAccSel.value, model:directModelSel.value, effort:directEffSel.value } : null;
      if (targets[0] === 'local' && !direct.pipeline && !direct.compare && (!chosen?.account || !chosen.model || directEffSel.disabled)) {
        return toast('로컬 LLM 서버와 모델을 확인한 후 다시 보내세요.');
      }
      const reviewRequested = !direct.pipeline && !mainReview.parentElement.hidden && mainReview.checked;
      const selectedText = quotedMsg?.text || '';
      const referenceIndex = quotedMsg?.index;
      if (quotedMsg) setQuotedMsg(null);
      if (sid && activeTermId) window.HUB_UX?.drafts?.clear?.(`term:${activeTermId}`, typed);
      if (flowImages.length) chatAttCtl.discard(flowImages);
      clearRequestDraft();
      showRequestCommands();
      fitRep();
      submittedHistory?.sent(typed, { preserveNewerDraft: true });

      const curTerm = findLiveTerm();
      const startedAt = curTerm?.startedAt;
      const curTermId = curTerm?.id ? String(curTerm.id) : '';
      const callSid = resolveTermSessionId(curTerm) || sid || '';
      const sessionKey = callSid || (curTermId ? `term:${curTermId}` : recoveryKey);
      const end = chatHost?._chatTranscriptEnd;
      const lastGi = Number.isSafeInteger(end) ? end - 1 : Number(Array.from(chatHost?.querySelectorAll('.msg[data-gi]') || []).at(-1)?.dataset.gi ?? -1);
      chatHost?._onChatSubmit?.({ direct:true });
      const directAttachments = flowImages.map(item => item.path);
      const isBeforePipe = direct.pipeline === 'before' || direct.pipeline === 'before-after';
      const beforeLockKey = pipelineKey(curTermId, startedAt, callSid);
      const beforeLock = isBeforePipe ? { kind: direct.pipeline, targets, callIds: [], startedAt: Date.now() } : null;
      if (beforeLock) {
        chatPipelineLocks.set(beforeLockKey, beforeLock);
        syncPipelineLock();
      }
      const runDirect = async (targetAg) => {
        const pref = window.HUB_DIRECT_CLI.getPref(targetAg);
        const cfgAcc = window.__hubDelegationConfig?.accounts?.[targetAg] || '';
        const cfgModel = window.__hubDelegationConfig?.models?.[targetAg] || '';
        const cfgEff = window.__hubDelegationConfig?.efforts?.[targetAg] || '';
        const current = chosen?.agent === targetAg ? chosen : null;
        const chosenAcc = current?.account || cfgAcc || pref.account;
        const lastModel = targetAg==='agy' && pref.successAccount===chosenAcc ? pref.successModel : undefined;
        const chosenModel = current?.model ?? (cfgModel || (lastModel ?? pref.model) || '');
        const chosenEff = current?.effort ?? (cfgEff || pref.effort);
        window.HUB_DIRECT_CLI.setPref(targetAg, { account: chosenAcc, model: chosenModel, effort: chosenEff });
        const callId = `dc-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
        if (beforeLock) beforeLock.callIds.push(callId);
        const ac = new AbortController();
        window.HUB_DIRECT_CLI.registerController(callId, ac);
        const startedAt = Date.now();
        window.HUB_DIRECT_CLI.addCall(sessionKey, {
          id: callId,
          server: true,
          compareId,
          sessionId: callSid,
          termId: curTermId,
          afterIndex: lastGi,
          ts: startedAt,
          startedAt,
          agent: targetAg,
          accountLabel: chosenAcc === 'auto' ? '자동 계정' : chosenAcc === 'default' ? '기본 로그인' : chosenAcc,
          model: chosenModel,
          effort: chosenEff,
          question,
          referenceIndex,
          referenceText: selectedText,
          status: 'running',
          reply: '',
          error: '',
          ms: 0,
        });
        syncConn();
        window.HUB_DIRECT_CLI.notifyStatusChange();
        let streamed = '', frame;
        const updateTime = () => window.HUB_DIRECT_CLI.updateDirectTime(ac.body, startedAt, streamed);
        const tickTimer = setInterval(updateTime, 250);
        const paintStream = () => {
          frame = 0;
          if (ac.signal.aborted || !ac.mount) return;
          window.HUB_DIRECT_CLI.updateCall(sessionKey,callId,{reply:streamed});
          window.HUB_DIRECT_CLI.paintDirectText(ac.body, streamed, paintStream, targetAg);
        };
        ac.mount = el => {
          ac.body = el;
          window.HUB_DIRECT_CLI.paintDirectText(el, streamed, paintStream);
          updateTime();
        };
        const refreshResult = () => {
          ac.mount = null;
          const feed = ac.body?.isConnected ? ac.body.closest('.chat-scroll') : chatHost;
          if (feed?.isConnected && feed._refreshDirect?.(sessionKey) === false) feed._triggerPoll?.();
        };
        chatHost?._triggerPoll?.();
        try {
          const r = await window.HUB_DIRECT_CLI.streamSidechat({
            callId,
            compareId,
            afterIndex: lastGi,
            sessionId: callSid,
            termId: curTermId,
            ...(reviewRequested && startedAt && {reviewWithMain:true,expectedStartedAt:startedAt,reviewCount:targets.length}),
            selectedText,
            referenceIndex,
            question: targetAg !== 'gflow' && directAttachments.length ? [directAttachments.map(quotePath).join(' '), question].filter(Boolean).join(' ') : question,
            agent: targetAg,
            cwd,
            account: chosenAcc,
            model: chosenModel,
            effort: chosenEff,
            fast: chosenEff === 'low',
            allowReadTools: true,
            ...(targetAg === 'gflow' && directAttachments.length ? { attachments: directAttachments } : {}),
          }, {
            signal: ac.signal,
            onMeta: (m) => {
              if (m.accountLabel) {
                window.HUB_DIRECT_CLI.updateCall(sessionKey, callId, { accountLabel: m.accountLabel });
                const header = ac.body?.closest('.msg-direct-a')?.querySelector('.direct-card-hd');
                if (header) header.title = '계정: ' + m.accountLabel;
              }
            },
            onDelta: (txt) => {
              streamed += txt;
              frame ||= requestAnimationFrame(paintStream);
            },
          });
          cancelAnimationFrame(frame);
          ac.signal.throwIfAborted();
          clearInterval(tickTimer);
          window.HUB_DIRECT_CLI.clearController(callId);
          const finalReply = r.reply || streamed || '';
          if (targetAg==='agy' && finalReply.trim() && finalReply!=='(응답 없음)')
            window.HUB_DIRECT_CLI.setPref('agy',{successAccount:chosenAcc,successModel:r.model ?? chosenModel});
          const output = ac.body?.isConnected && ac.body;
          if (output && !output.dataset.streaming) window.hubStyleFx?.handoff?.(output,targetAg);
          window.HUB_DIRECT_CLI.updateCall(sessionKey, callId, {
            status: 'done',
            reply: finalReply,
            mainReview:r.mainReview,
            accountLabel: r.accountLabel || undefined,
            ms: r.ms || (Date.now() - startedAt),
          });
          syncConn();
          window.HUB_DIRECT_CLI.notifyStatusChange();
          refreshResult();
          return { id: callId, agent: targetAg, status: 'done', reply: finalReply };
        } catch (err) {
          cancelAnimationFrame(frame);
          clearInterval(tickTimer);
          window.HUB_DIRECT_CLI.clearController(callId);
          if (targetAg === 'gflow' && !repIn.value) { repIn.value = typed; fitRep(); }
          const errMsg = err.name === 'AbortError' ? '요청이 중단되었습니다.' : (err.message || '위임 실패');
          window.HUB_DIRECT_CLI.updateCall(sessionKey, callId, {
            status: 'error',
            cancelled: err.name === 'AbortError',
            confirmedError: err.status === 'error',
            error: errMsg,
            ms: err?.ms || (Date.now() - startedAt),
          });
          syncConn();
          window.HUB_DIRECT_CLI.notifyStatusChange();
          refreshResult();
          return { id: callId, agent: targetAg, status: 'error', reply: '', error: errMsg };
        }
      };
      const results = await Promise.all(targets.map(runDirect));
      if (isBeforePipe) {
        const doneList = results.filter((x) => x?.status === 'done' && x.reply);
        if (beforeLock?.cancelled || !doneList.length || !curTermId) {
          chatPipelineLocks.delete(beforeLockKey);
          syncPipelineLock();
          if (!beforeLock?.cancelled && doneList.length && !curTermId) {
            toast('사전 검토가 완료되었습니다. 실행 중인 터미널이 없어 자동 전달은 건너뛰었습니다.', 5000);
          }
        } else {
          const reqForSession = direct.sessionQuestion || question;
          const handoff = doneList.length === 1
            ? window.HUB_DIRECT_CLI.buildDirectApplyPrompt(doneList[0], { extraRequest: reqForSession })
            : [
                ...doneList.map((item) => `[다른 AI(@${item.agent}) 사전 응답]\n${String(item.reply).trim().slice(0, 4500)}`),
                `[원래 사용자 요청]\n${reqForSession}`,
                '다른 AI의 의견은 참고 자료입니다. 원래 요청과 작업 상태를 직접 대조해 상충하는 제안의 타당성을 판단하고 요청 범위에서만 반영하세요. 판단 근거와 검증 결과를 요약하세요.',
              ].join('\n\n');
          let delivered = false, pending;
          try {
            if (!offlineChat.matches({id:curTermId,startedAt,sessionId:callSid}))
              throw new Error('대화가 바뀌었습니다. 원래 세션에서 다시 보내세요.');
            pending = chatHost ? recordPendingChatMessage(chatHost, { termId: curTermId, text: handoff, submittedText: handoff }) : null;
            const sendRes = await sendTerminalAction('/api/term/send', { id:curTermId, expectedStartedAt:startedAt, expectedSessionId:callSid || undefined, text:handoff, submit:true, clearDraft:false });
            delivered = true;
            if (pending && sendRes.promptDigest) pending.promptDigest = sendRes.promptDigest;
            void refreshOverview?.();
            if (direct.pipeline === 'before-after' && Array.isArray(direct.afterTargets)) {
              const afterRes = await scheduleReview(curTermId,startedAt,callSid,direct.afterTargets,question);
              chatPipelineLocks.delete(beforeLockKey);
              if (afterRes?.pipeline) window.HUB_OPS?.upsertPipelineState?.(afterRes.pipeline);
              syncPipelineLock();
              toast(`사전(${doneList.map((x) => `@${x.agent}`).join('·')}) 결과를 전달했습니다. 작업 완료 후 ${afterRes.pipeline?.agent || direct.afterTargets.join(' · ')}에서 자동 검토합니다`);
            } else {
              chatPipelineLocks.set(beforeLockKey, { kind: 'before-session', targets: doneList.map((x) => x.agent), startedAt: Date.now(), seenBusy: false });
              syncPipelineLock();
              toast(`${doneList.map((x) => `@${x.agent}`).join(' · ')} 결과를 현재 세션에 전달해 본 작업을 시작했습니다`);
            }
          } catch (err) {
            chatPipelineLocks.delete(beforeLockKey);
            syncPipelineLock();
            if (delivered) return toast(`작업은 전달됐지만 후행 검토 예약에 실패했습니다. ${err.message}`, 6000, 'danger');
            if (pending && typeof removePendingChatMessage === 'function') removePendingChatMessage(chatHost, pending);
            toast(`사전 응답 완료 (세션 자동 전달 실패: ${err.message})`, 4000, 'danger');
          }
        }
      }
      return;
    }
    const nativeCommand = areaReview ? null : slash?.native(typed);
    if (!areaReview && !nativeCommand?.tui && chatAttCtl.isLoading()) return toast('첨부 파일을 준비하는 중입니다…');
    const infer = !areaReview && typed && !nativeCommand && !previous?.error && !chatAttCtl.hasItems() && !quotedMsg;
    if (infer && !live) {
      const term = findLiveTerm();
      resolvingArtifact = true;
      try {
        const paths = await inferChatArtifacts(typed, { chatHost, sid: resolveTermSessionId(term) || sid, termId: term?.id || activeTermId });
        if (!barHost.isConnected || repHist !== submittedHistory || requestDraft().trim() !== typed) return;
        if (!chatAttCtl.hasItems() && !quotedMsg) chatAttCtl.addPaths(paths);
      } catch {
        if (!barHost.isConnected || repHist !== submittedHistory || requestDraft().trim() !== typed) return;
      } finally { resolvingArtifact = false; }
      if (chatAttCtl.isLoading()) return toast('첨부 파일을 준비하는 중입니다…');
    }
    const attachments = failed?.attachments || (areaReview || nativeCommand?.tui ? [] : chatAttCtl.snapshot());
    if (nativeCommand?.clearsChat && (attachments.length || quotedMsg)) {
      return toast('새 대화를 시작하려면 첨부와 인용을 먼저 해제하세요.');
    }
    const isPromptSlash = Boolean(nativeCommand && !nativeCommand.clearsChat && !nativeCommand.tui && (nativeCommand.takesArgs || attachments.length || nativeCommand.text.trim() !== nativeCommand.command));
    // An attachment at the start of a restored message must not look like a CLI command.
    const withFiles = paths => {
      const files = paths.map(quotePath);
      if (files.length && /^[\/@]/.test(files[0])) files[0] = `"${files[0]}"`;
      return [...files, typed].filter(Boolean).join(' ');
    };
    const bodyText = attachments.length ? withFiles(attachments.map(item => item.path)) : typed;
    if (!bodyText) return;
    const quote = failed ? failed.quote : areaReview || (nativeCommand && !isPromptSlash) ? null : quotedMsg;
    const quotePrefix = quote ? window.messageQuote.block(quote) + '\n\n' : '';
    const nativeText = nativeCommand
      ? (attachments.length || quotePrefix
          ? `${nativeCommand.command} ${quotePrefix}${[...attachments.map(item => quotePath(item.path)), nativeCommand.text.slice(nativeCommand.command.length).trim()].filter(Boolean).join(' ')}`
          : nativeCommand.text)
      : '';
    let text = nativeText || `${quotePrefix}${bodyText}`;
    const picker=$('[data-cooperate]',barHost);
    const cooperate=!nativeCommand&&!areaReview&&(retry ? failed?.cooperate : queuedItem ? queuedItem.cooperate : picker?.value);
    const mode = queuedItem || cardTarget ? undefined : failed?.deliveryMode || delivery?.mode;
    if (cooperate && mode==='now') return toast('협업 검토를 함께 보내려면 일반 전송 또는 작업 완료 후 실행을 선택하세요.');
    if (mode && ((!live?.supportsFollowup && !(mode==='after' && live?.supportsAfterTurn)) || nativeCommand || (!failed &&
        (String(live.id)!==delivery.id || live.startedAt!==delivery.startedAt)))) {
      return toast('현재 세션에서 이 전송 방식을 사용할 수 없습니다. 일반 메시지인지 확인하세요.');
    }
    const owner=cooperate&&live;
    if(cooperate){
      if(!owner||picker.hidden||localSelected()||userEditedSettings||getConfig().agent!==owner.agent)
        return toast('현재 실행 중인 세션에서 계정·모델 변경 없이 협업을 선택하세요.');
      if (offlineChat.disconnected()) return toast('연결 후 협업 요청을 보내세요. 입력은 유지됩니다.');
      if (!retry && !queuedItem) picker.value='';
    }
    if (mode && !failed) setDelivery();
    const offline = live && offlineChat.disconnected();
    if (offline && (!live.startedAt || !state.features?.deliveryReceipts)) return toast('연결 후 전송하세요. 입력은 유지됩니다.');
    const record = { deliveryMode:mode, cooperate, typed, text, attachments, quote, ...chatSendCursor(chatHost), areaReview: Boolean(areaReview), fromCard:!!cardTarget, sending: true };
    const lookup = live && !offline && infer && !previous?.sending
      ? inferChatArtifacts(typed, { chatHost, sid: resolveTermSessionId(live) || sid, termId:live.id }).catch(() => []) : null;
    if (live) record.destination = {id:String(live.id), startedAt:live.startedAt, sessionId:live.sessionId};
    const job = live && {
      mode, fromCard:!!cardTarget, host:chatHost, startedAt:live.startedAt, sessionId:live.sessionId, progress:!offline && window.ChatProgress?.ready()?.catch(() => {}),
      entry:{ text, submittedText:text, termId:String(live.id), sending:true, ...chatSendCursor(chatHost), until:Date.now()+30000 }
    };
    if (job && failed?.heldId) {
      job.durable=offlineChat.resume(failed,live);
      if (!job.durable) return toast('실행 계정이나 대화가 변경됐습니다. 원래 세션을 확인하세요.');
      job.durable.acceptUncertain=acceptUncertain;
      record.heldId=failed.heldId;
      record.heldOwner=failed.heldOwner;
      record.heldSessionId=failed.heldSessionId;
    }
    const saving = job && !cooperate && !nativeCommand && (!retry || failed?.saveFailed) &&
      mode !== 'now' && live.startedAt && state.features?.deliveryReceipts
      ? offlineChat.reserve(recoveryKey, live, job, offline, failed) : null;
    const atEnd = job && !keepDraft && chatHost?.hasAttribute('data-streaming') && ChatFeed.atEnd(chatHost);
    if (!areaReview && !keepDraft && repHist === submittedHistory && (!job?.durable || requestDraft().trim()===draft)) {
      if (failed) clearRestoredDraft(failed);
      else {
        clearRequestDraft();
        chatAttCtl.discard(attachments);
        if (quote && quotedMsg === quote) setQuotedMsg(null);
        fitRep();
      }
    } else if (areaReview && !cardTarget) {
      repIn.readOnly = true;
    }
    let stored;
    if (job) {
      chatHost?._onChatSubmit?.({atEnd});
      stageChatSend(recoveryKey, job, retry);
      if (!retry && !areaReview && !document.hidden && chatHost?.isConnected) {
        requestAnimationFrame(() => {
          const card=chatHost.querySelector('#chatLiveHost .msg-pending');
          if (chatHost.isConnected && card?._lines?.some(row=>row.item===job.entry))
            hubReadPace.echo(performance.now()-started);
        });
      }
      window.hubMotion?.icon?.(repBtn, offline || job.ready || mode==='after' ? 'queued' : 'send');
      if (job.ready) await job.ready;
      if (saving) {
        const savingHint = setTimeout(() => {
          job.entry.queueLabel = '저장 중…';
          paintChatPending(job.host);
        }, 500);
        stored = await saving;
        clearTimeout(savingHint);
        job.entry.saving = false;
        if (stored && job.earlier?.length) await offlineChat.waitForEarlier(job);
      }
    } else if (!areaReview) window.hubMotion?.icon?.(repBtn,'send');
    sendingReply = true;
    chatSendRecovery.set(recoveryKey, record);
    if (previous?.error) showSendError();
    repBtn.disabled = true;
    repBtn.classList.add('is-sending');
    repBtn.setAttribute('aria-label', '전송 중…');
    repBtn.insertAdjacentHTML('beforeend', '<span class="typing-dots" aria-hidden="true"><i></i><i></i><i></i></span>');
    if (job && requestDraft().trim()) updateSendAvailability();
    try {
      if (saving) {
        if (!stored) {
          const err=offlineChat.unsaved(job.durable,record);
          job.durable = null;
          throw err;
        }
        if (offline || offlineChat.disconnected()) {
          offlineChat.defer(job, true);
          return {queued:true};
        }
        if (job.entry.queueLabel) {
          job.entry.queueLabel = '';
          paintChatPending(job.host);
        }
      }
      if (saving || job?.ready) {
        const cursor = chatSendCursor(job.host);
        cursor.minIndex = Math.max(record.minIndex, cursor.minIndex);
        Object.assign(job.entry, cursor);
        Object.assign(record, cursor);
      }
      // The sender owns its receipt while waiting for attachment and SMART data.
      if (job) job.prepareText = async () => {
        const paths = lookup && await lookup;
        if (paths?.length) {
          record.attachments = paths.map(path => ({path}));
          record.text = job.entry.text = job.entry.submittedText = text = withFiles(paths);
          paintChatPending(job.host);
        }
        rememberLongPrompt(record, chatHost);
        rememberLongPrompt(job.entry, job.host);
        return text;
      };
      else rememberLongPrompt(record, chatHost);
      if(cooperate){
        await sendToTerm(owner,text,{job,waitForReady:owner.status!=='busy',cooperate,resendIfMissing:retry});
        syncConn();
        return;
      }
      const launchAndSend = async () => {
        if (localSelected() || !nativeCommand) return launchWithConfig({ record });
        const term = await launchWithConfig();
        if (!term?.id) throw new Error('터미널을 열 수 없습니다.');
        await sendToTerm(term, text, { waitForReady: true, nativeCommand, record });
        return term;
      };
      if (!live && localSelected()) return await launchAndSend();
      const existing = live || findLiveTerm();
      if (existing) {
        if (!live && areaReview) throw artifactTargetChanged();
        if (!live && launchChanged(existing)) return await launchAndSend();
        try {
          const result = await sendToTerm(existing, text, { job, record, waitForReady: !!cardTarget || existing.status !== 'busy', resendIfMissing: retry, nativeCommand });
          syncConn();
          return result;
        } catch (sendErr) {
          if (cardTarget || job && (job.durable || job.mode || job.ready || !barHost.isConnected || repHist !== submittedHistory)) throw sendErr;
          if (sendErr.delivery !== 'not-sent' ||
            (sendErr.code !== 'TERMINAL_EXITED' && !/no such running terminal/i.test(String(sendErr.message || '')))) throw sendErr;
          // Cached terminal exited between polls — refresh and transparently resume & deliver.
          if (String(activeTermId) === String(existing.id)) activeTermId = null;
          existing.exited = 0;
          await refreshOverview();
          const fresh = findLiveTerm();
          if (fresh && String(fresh.id) !== String(existing.id)) {
            await sendToTerm(fresh, text, { record, waitForReady: true, resendIfMissing: retry, nativeCommand });
            syncConn();
            return;
          }
          await launchAndSend();
          return;
        }
      }
      if (activeConsolePid) {
        if (getConfig().agent !== baseAgent) return await launchAndSend();
        record.consoleTarget = consoleTarget;
        if (!consoleAddressCurrent(consoleTarget) || (consoleLink && !consoleLink.canSend()))
          throw Object.assign(new Error('연결된 콘솔 창을 확인할 수 없습니다.'), { delivery:'not-sent' });
        const pending = !nativeCommand && recordPendingChatMessage(chatHost, {
          consolePid: activeConsolePid, consoleTarget, text, sending: true,
        });
        if (pending) paintChatPending(chatHost);
        try {
          const r = await sendTerminalAction('/api/console/send', {
            ...consoleTarget, text, submit: true, resendIfMissing: retry, nativeSlash: !!nativeCommand,
          });
          if (pending) {
            pending.sending = false;
            pending.until = Date.now() + 30000;
            if (r.submittedText) pending.submittedText = r.submittedText;
            paintChatPending(chatHost);
            chatHost._triggerPoll?.();
          }
          syncConn();
          if (nativeCommand?.tui) toast('명령 결과는 연결된 CLI 창에서 확인하세요.');
          return r;
        } catch (error) {
          removePendingChatMessage(chatHost, pending);
          throw error;
        }
      }
      return await launchAndSend();
    } catch (er) {
      if (job?.durable && !retry && (er===offlineChat.waitForRebind || (offlineChat.disconnected() && !er.delivery))) {
        if (record.confirmed) return;
        offlineChat.defer(job);
        return {queued:true};
      }
      if (er.name === 'TimeoutError') er = new Error('1분 동안 접수를 확인하지 못했습니다. 다시 보내기 전에 대화 기록을 확인하세요.');
      const failedTerm = state.terms.find(t => String(t.id) === String(er.failedTermId || activeTermId));
      const recoverySid = job?.sessionId || sid || resolveTermSessionId(failedTerm);
      const targetChanged = job && failedTerm && (job.startedAt !== failedTerm.startedAt ||
        (job.sessionId && failedTerm.sessionId && job.sessionId !== failedTerm.sessionId));
      if (!cardTarget && !targetChanged && !cooperate && !nativeCommand && (recoverySid || er.failedTermId) && getConfig().agent === 'codex' && er.code === 'CODEX_SOURCE_MISSING' && er.delivery === 'not-sent') {
        try {
          const cfg = getConfig();
          const recovered = await api('/api/term/new', { method: 'POST', body: {
            kind: 'codex', resume: recoverySid || undefined, recoverFollowUp: text, failedTermId: er.failedTermId, cwd,
            model: cfg.model || undefined, effort: cfg.effort || undefined, account: cfg.account || undefined,
          } });
          if (!recovered.recovered || !recovered.id) throw Object.assign(
            new Error(recovered.error || '복구 세션으로 전송하지 못했습니다.'), { delivery: recovered.delivery });
          if (job?.durable) await offlineChat.forget(job.durable);
          await refreshOverview();
          if (barHost.isConnected && repHist === submittedHistory) openResumedTerm(recovered, { kind: 'codex' }, 'chat');
          toast('남아 있는 대화 이력과 메시지를 새 Codex 세션에 전달했습니다.');
          return;
        } catch (recoveryError) {
          er = recoveryError;
        }
      }
      if (areaReview && !cardTarget) throw er;
      if (record.confirmed && er.delivery !== 'not-sent' && !er.held) return;
      record.confirmed = false;
      record.error = chatDeliveryError(er);
      record.uncertain = er.delivery !== 'not-sent';
      if (job && record.uncertain) record.priorEchoes = previousChatEchoes(job);
      record.failedTermId = er.failedTermId;
    } finally {
      sendingReply = false;
      record.sending = false;
      if (record.error && job?.durable && !await offlineChat.hold(job.durable,record)) {
        job.handledElsewhere = true;
        record.error = '';
      }
      if (record.error) {
        if (job) removePendingChatMessage(job.host, job.entry);
        chatSendRecovery.set(recoveryKey, record);
        if (!barHost.isConnected) $('.chat-comp-host', $('#view'))?._restoreFailedSend?.(recoveryKey, record);
        else restoreSendDraft(record);
        chatHost?._triggerPoll?.();
      } else {
        chatSendRecovery.delete(recoveryKey);
        if (repHist === submittedHistory && repIn.isConnected && !requestDraft().trim()) {
          const drafts = window.HUB_UX?.drafts;
          for (const key of [draftKey, sid && activeTermId && `term:${activeTermId}`]) {
            if (key && drafts?.get?.(key)?.trim() === typed) drafts.clear(key);
          }
        }
        if (pasteHintEl) pasteHintEl.hidden = true;
        if (!areaReview && !job?.handledElsewhere && !job?.offline) submittedHistory?.sent(typed, { preserveNewerDraft: true });
      }
      showSendError();
      if (job?.durable && !job.offline && !record.error && record.confirmed) await offlineChat.forget(job.durable);
      if (job?.offline) void offlineChat.send(job);
      else advanceChatSend(recoveryKey, job);
      queueHubPaint();
      if (repBtn.isConnected) {
        repIn.readOnly = false;
        repBtn.disabled = !!consoleLink && !consoleLink.canSend();
        repBtn.classList.remove('is-sending');
        repBtn.setAttribute('aria-label', '대화 전송');
        repBtn.querySelector('.typing-dots')?.remove();
        updateSendAvailability();
      }
    }
  };
  barHost._sendAreaReview = text => sendReply(false, text);
  if (chatHost) chatHost._sendCardPrompt = (cardTarget,text) => sendReply(false,text,{cardTarget});
  const commandStatus = $('[data-chat-command-status]', barHost);
  const commandBadges = $('[data-chat-command-badges]', commandStatus);
  const canComposeMore = () => commandDraft.length > 0 && typeof isComposableSlash === 'function' && commandDraft.every((c) => isComposableSlash(c.label));
  const showRequestCommands = (command, kind) => {
    if (!sendingReply) {
      const raw = repIn.value.trimStart();
      const typed = raw.trimEnd();
      let changed = false;
      if (!commandDraft.length) {
        const direct = /^[@/]/.test(typed) && parseChatDirectRequest(typed, findLiveTerm()?.agent || getConfig().agent);
        // Wait for a delimiter so typing a path such as /goal/results can't activate /goal halfway through.
        if (command && /^\S+\s/.test(raw)) {
          commandDraft = [{ kind, label: command }];
          repIn.value = raw.replace(/^\S+\s+/, '');
          changed = true;
        } else if (direct?.targets && !direct.pipeline && !/^@\S*$/.test(direct.question)) {
          commandDraft = direct.targets.map(target => ({ label: `@${target}` }));
          if (direct.compare && /^@compare\s/i.test(typed)) commandDraft.unshift({ label: '@compare' });
          repIn.value = direct.question;
          changed = true;
        }
      } else if (command && /^\S+\s/.test(raw) && canComposeMore() && isComposableSlash(command)) {
        const norm = command.toLowerCase();
        if (!commandDraft.some((c) => String(c.label || '').toLowerCase() === norm)) {
          commandDraft.push({ kind, label: command });
        }
        repIn.value = raw.replace(/^\S+\s+/, '');
        changed = true;
      }
      if (changed) {
        repIn.setSelectionRange(repIn.value.length, repIn.value.length);
        fitRep();
      }
    }
    const html = commandDraft.map(({ kind: type, label }, index) => {
      const name = type === 'CLI' ? nativeDescription(label.slice(1).toLowerCase()) : '';
      const remove = document.documentElement.lang === 'en' ? 'Remove command' : '명령 제거';
      return `<button type="button" class="badge tag c" data-remove-command="${index}" title="${remove}" aria-label="${esc(type ? [name,label,remove].filter(Boolean).join(' ') : label)}">${type ? `<span>${esc(type)}</span>${name ? '<span>'+esc(name)+'</span>' : ''}` : ''}<code translate="no">${esc(label)}</code><span aria-hidden="true">${window.UI_ICO.close}</span></button>`;
    }).join('');
    if (commandBadges.innerHTML !== html) commandBadges.innerHTML = html;
    if (commandStatus.hidden !== !commandDraft.length) commandStatus.hidden = !commandDraft.length;
  };
  commandBadges.onclick = event => {
    const button = event.target.closest('[data-remove-command]');
    if (!button || sendingReply) return;
    commandDraft.splice(Number(button.dataset.removeCommand), 1);
    if (commandDraft.length < 3) commandDraft = commandDraft.filter(({ label }) => label !== '@compare');
    repIn.dispatchEvent(new Event('input', { bubbles: true }));
    repIn.focus();
  };
  slash = typeof bindSlashPicker === 'function' ? bindSlashPicker(repIn, () => {
    const term = findLiveTerm();
    const cfg = getConfig();
    return {
      term, sid: resolveTermSessionId(term) || sid,
      cwd: term?.cwd || cwd,
      agent: userEditedSettings ? cfg.agent : term?.agent || cfg.agent,
      accountId: userEditedSettings ? cfg.account : term?.account?.id || cfg.account,
      openChatAction: (action, args) => action === 'android'
        ? openAndroidTestDevice(file => chatAttCtl.addFiles([file]))
        : openSlashChatAction(action, args, barHost, chatHost),
    };
  }, sendReply, { showButton: false, onCommand: showRequestCommands, canPick: () => (!commandDraft.length ? 'all' : canComposeMore() ? 'composable' : false) }) : null;
  let historyLife;
  function bindHistory(key) {
    historyLife?.abort();
    historyLife = new AbortController();
    uneditedFallback = repIn.value || chatSendRecovery.has(recoveryKey) ? '' : window.HUB_UX?.drafts?.get?.(draftKey);
    lastSidebarDraft = uneditedFallback || '';
    return window.bindPromptHistory?.(repIn, key, {
      lifetime:AbortSignal.any([uiLifetime.signal, historyLife.signal]),
      getValue:requestDraft, fallbackDraft:uneditedFallback,
      onChange: () => { commandDraft = []; fitRep(); },
    });
  }
  let repHist = bindHistory(draftKey);
  restoreDraftParts();
  uiLifetime.signal.addEventListener('abort', parkDraftParts, {once:true});
  if (recovered && !recovered.sending) {
    restoreSendDraft(recovered);
    showSendError();
  }
  slash?.syncCommand(true);
  repBtn.onclick = () => sendReply();
  if (typeof window.bindEnterSubmit === 'function') window.bindEnterSubmit(repIn, () => sendReply());
  else repIn.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); sendReply(); } };
}

function openResumedTerm(t, request, tab) {
  const isAgy = request.kind === 'agy';
  const saved = getSavedTermTab(null);
  select({ kind: 'term', id: t.id, ...(request.resume ? { historySession: request.resume } : {}), ...(isAgy ? { agyResume: request.resume } : {}) }, tab || saved || (isAgy ? 'split' : undefined));
}

function resolveTermSessionId(t) {
  if (!t) return null;
  if (t.sessionId) return t.sessionId;
  if (t.projectTask) return null;
  if (state.sel.kind === 'term' && String(state.sel.id) === String(t.id) && state.sel.historySession) return state.sel.historySession;
  if (t.agy || t.agent === 'agy') return state.sel.kind === 'term' && String(state.sel.id) === String(t.id) ? state.sel.agyResume || null : null;
  return null;
}
