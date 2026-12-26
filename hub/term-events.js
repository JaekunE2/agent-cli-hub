'use strict';
const fs = require('fs');
const path = require('path');

/**
 * Persistent store for terminal-level events (mode/model/effort changes, interactive questions, selections)
 * that may not be emitted to CLI JSONL transcripts.
 */
function createTermEventStore(filePath, { maxEvents = 2000 } = {}) {
  let state = { events: [] };
  let rev = 1;

  try {
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    if (raw && Array.isArray(raw.events)) state.events = raw.events;
  } catch {}

  let lookup;
  const save = () => {
    lookup = null;
    rev++;
    if (!filePath) return;
    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      const tmp = `${filePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(state, null, 2), 'utf8');
      fs.renameSync(tmp, filePath);
    } catch {}
  };

  function record({ termId = null, sessionId = null, agent = '', kind = 'setting', role = 'assistant', text = '', ts = new Date().toISOString() }) {
    const cleanText = String(text || '').trim().slice(0, 1200);
    if (!cleanText) return null;
    const tid = termId != null ? String(termId) : null;
    const sid = sessionId ? String(sessionId) : null;
    const tsMs = Date.parse(ts) || Date.now();

    // Deduplicate identical consecutive events within 8s for the same term/session
    for (let i = state.events.length - 1; i >= 0 && i >= state.events.length - 12; i--) {
      const prev = state.events[i];
      const sameTarget = (sid && prev.sessionId === sid) || (tid && prev.termId === tid);
      if (!sameTarget) continue;
      const prevMs = Date.parse(prev.ts) || 0;
      if (prev.text === cleanText && Math.abs(tsMs - prevMs) < 8000) return prev;
    }

    const ev = {
      id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`,
      termId: tid,
      sessionId: sid,
      agent: String(agent || ''),
      kind,
      role: role === 'user' ? 'user' : 'assistant',
      text: cleanText,
      ts: new Date(tsMs).toISOString(),
    };
    state.events.push(ev);
    if (state.events.length > maxEvents) state.events = state.events.slice(-maxEvents);
    save();
    return ev;
  }

  // Index once per revision, including after eviction or a late session binding.
  function groups() {
    if (lookup) return lookup;
    const sessions = new Map(), pending = new Map();
    for (const ev of state.events) {
      const key = ev.sessionId || ev.termId;
      if (key == null) continue;
      const map = ev.sessionId ? sessions : pending;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(ev);
    }
    return lookup = { sessions, pending };
  }

  function bindPending(resolve) {
    const { pending } = groups();
    if (!pending.size) return 0;
    const updates = [];
    for (const [id, events] of pending) {
      const sid = resolve(id);
      if (sid) updates.push([events, String(sid)]);
    }
    let changed = 0;
    for (const [events, sid] of updates) {
      for (const ev of events) ev.sessionId = sid;
      changed += events.length;
    }
    if (changed) save();
    return changed;
  }

  function bindSession(termId, sessionId) {
    if (termId == null || !sessionId) return 0;
    const tid = String(termId);
    return bindPending(id => id === tid && sessionId);
  }

  function forSession(sessionId) {
    if (!sessionId) return [];
    const events = groups().sessions.get(String(sessionId));
    return events ? events.slice().sort((a, b) => (Date.parse(a.ts) || 0) - (Date.parse(b.ts) || 0)) : [];
  }

  // A transcript is polled repeatedly. Streaming edits can mutate a row in place.
  const messageKeys = new WeakMap();
  function metadata(m) {
    let entry = messageKeys.get(m);
    if (entry && entry.role === m.role && entry.text === m.text && entry.ts === m.ts) return entry;
    const prefix = String(m.text || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    entry = { role:m.role, text:m.text, ts:m.ts, key:`${m.role}|${prefix}`, at:Date.parse(m.ts || '') };
    messageKeys.set(m, entry);
    return entry;
  }

  function mergeIntoMessages(messages, sessionId) {
    const evs = forSession(sessionId);
    if (!evs.length) return messages;
    // The extra terminal rows are bounded. Avoid indexing the entire transcript on every poll.
    const extra = new Map();
    for (const ev of evs) {
      const { key, at, role, text, ts } = metadata(ev);
      if (!extra.has(key)) extra.set(key, { message: { role, text, ts }, order: 1e9, at });
    }
    const rows = Array.isArray(messages) ? messages : [];
    let last = -Infinity, ordered = true;
    for (const row of rows) {
      const { key, at } = metadata(row);
      if (extra.size) extra.delete(key);
      if (!(at >= last)) ordered = false;
      last = at;
    }
    const additions = Array.from(extra.values());
    // Ties go to the original chat row. Missing or out-of-order timestamps use the stable fallback.
    if (ordered && additions.every(row => Number.isFinite(row.at))) {
      if (!additions.length) return rows;
      const result = [];
      let i = 0;
      for (const row of rows) {
        const at = metadata(row).at;
        while (i < additions.length && additions[i].at < at) result.push(additions[i++].message);
        result.push(row);
      }
      while (i < additions.length) result.push(additions[i++].message);
      return result;
    }
    const merged = rows.map((message, order) => ({ message, order, at: metadata(message).at }));
    for (const row of additions) merged.push(row);
    merged.sort((a, b) => (a.at - b.at) || (a.order - b.order));
    return merged.map(row => row.message);
  }

  return {
    rev: () => rev,
    record,
    bindSession,
    bindPending,
    forSession,
    mergeIntoMessages,
  };
}

function normalizeDetectedModelEffort(rawModel, rawEffort, agent = '') {
  let m = String(rawModel || '').trim().replace(/[·|]+$/g, '').trim();
  let ef = String(rawEffort || '').trim().toLowerCase();
  if (!m) return { model: '', effort: ef, resetDefault: false };

  // Strip trailing effort token if attached with spaces or middle dot
  const trailingEff = /^(.*?)(?:\s*[·|]\s*|\s+)(low|medium|high|xhigh|max|ultra)$/i.exec(m);
  if (trailingEff && trailingEff[1].trim()) {
    m = trailingEff[1].trim();
    if (!ef) ef = trailingEff[2].toLowerCase();
  }
  const parenEff = /^(.*?)\s*\((low|medium|high|xhigh|max|ultra)\)$/i.exec(m);
  if (parenEff && parenEff[1].trim() && !/^orchestrator$/i.test(parenEff[1].trim())) {
    m = parenEff[1].trim();
    if (!ef) ef = parenEff[2].toLowerCase();
  }

  if (/^default(?:\b|\s|\()/i.test(m)) {
    return { model: '', effort: ef, resetDefault: true };
  }

  if (agent === 'agy' || /^gemini\s|^orchestrator\b|^gpt-oss\b/i.test(m)) {
    const g4 = /^gemini\s+4\s+(neon|carbon|argon|hydrogen)$/i.exec(m);
    if (g4) {
      const fam = g4[1].toLowerCase();
      const useEf = (ef === 'max' ? 'xhigh' : ef) || 'high';
      return { model: `gemini-4-${fam}-${useEf}`, effort: useEf, resetDefault: false };
    }
    if (/^gemini\s+3\.8\s+flash$/i.test(m)) {
      const useEf = (ef === 'max' || ef === 'xhigh' ? 'high' : ef) || 'medium';
      return { model: `gemini-3.8-flash-${useEf}`, effort: useEf, resetDefault: false };
    }
    const cl55 = /^claude\s+(opus|sonnet)\s+5\.5$/i.exec(m);
    if (cl55 && agent === 'agy') {
      const tier = cl55[1].toLowerCase();
      const useEf = (ef === 'max' || ef === 'xhigh' ? 'high' : ef) || 'high';
      return { model: `claude-${tier}-5-5-${useEf}`, effort: useEf, resetDefault: false };
    }
    if (/^gpt-oss\s*120b$/i.test(m)) {
      return { model: 'gpt-oss-120b-medium', effort: 'medium', resetDefault: false };
    }
    const orch = /^orchestrator(?:\s*\(\s*(neon|carbon|argon)\s*\))?$/i.exec(m);
    if (orch) {
      const v = (orch[1] || 'carbon').toLowerCase();
      return {
        model: v === 'carbon' ? 'gemini-pro-orchestrator' : `gemini-pro-orchestrator-${v}`,
        effort: '',
        resetDefault: false,
      };
    }
    const slugAgy = /^(gemini-4-(?:neon|carbon|argon|hydrogen)|gemini-3\.8-flash|claude-(?:opus|sonnet)-5-5|gpt-oss-120b)-(low|medium|high|xhigh)$/i.exec(m);
    if (slugAgy) {
      const useEf = ef ? (ef === 'max' ? 'xhigh' : ef) : slugAgy[2].toLowerCase();
      return { model: `${slugAgy[1].toLowerCase()}-${useEf}`, effort: useEf, resetDefault: false };
    }
  }

  if (agent === 'claude') {
    if (/^claude\s+opus\s+5\.5$|^opus\s+5\.5$/i.test(m)) return { model: 'claude-opus-5-5', effort: ef, resetDefault: false };
    if (/^claude\s+sonnet\s+5\.5$|^sonnet\s+5\.5$/i.test(m)) return { model: 'claude-sonnet-5-5', effort: ef, resetDefault: false };
    if (/^claude\s+fable\s+5\.2$|^fable\s+5\.2$/i.test(m)) return { model: 'claude-fable-5-2', effort: ef, resetDefault: false };
    if (/^claude\s+opus\s+4\.6$|^opus\s+4\.6$/i.test(m)) return { model: 'claude-opus-4-6', effort: ef, resetDefault: false };
    if (/^claude\s+sonnet\s+4\.6$|^sonnet\s+4\.6$/i.test(m)) return { model: 'claude-sonnet-4-6', effort: ef, resetDefault: false };
    if (/^(?:claude\s+)?(opus|sonnet|haiku)$/i.test(m)) return { model: RegExp.$1.toLowerCase(), effort: ef, resetDefault: false };
  }

  if (/^(?:gpt-[\w.-]+|o[1-9][\w.-]*|claude-[\w.-]+|gemini-[\w.-]+)$/i.test(m)) {
    return { model: m.toLowerCase(), effort: ef, resetDefault: false };
  }

  return { model: /^[a-z0-9][a-z0-9._:-]{0,119}$/i.test(m) ? m : '', effort: ef, resetDefault: false };
}

/**
 * Extract mode, model, effort, and interactive prompt state from a terminal screen snapshot.
 */
function parseTerminalScreenState(screenText, agent = '') {
  const s = String(screenText || '');
  const lines = s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const tail = lines.slice(-18).join('\n');
  const footer = lines.slice(-4).join('\n');

  let mode = '';
  if (/plan mode/i.test(tail)) mode = 'plan';
  else if (/accept edits/i.test(tail)) mode = 'accept-edits';
  else if (/bypass permissions/i.test(tail)) mode = 'bypass';
  else if (/auto mode/i.test(tail)) mode = 'auto';
  else if (agent === 'codex') {
    if (/\bread-only\b/i.test(footer)) mode = 'read-only';
    else if (/\bfull access\b/i.test(footer)) mode = 'full-access';
    else if (/\bworkspace-write\b/i.test(footer)) mode = 'workspace-write';
  }

  let rawModel = '';
  let rawEffort = '';
  const claudeParen = /Set model to\s+[^\r\n(]*\(\s*(claude-[\w.-]*[a-z0-9])\s*\)(?:[^\r\n]*?\b(low|medium|high|xhigh|max)\s+effort\b)?/i.exec(tail);
  const claudeSet = /Set model to\s+([^\r\n(]+?)(?:\s*\([^)]*\))?(?:\s*[·|-]\s*(low|medium|high|xhigh|max)(?:\s+effort)?)?\s*$/im.exec(tail);
  const codexSet = /(?:Model changed to|Switched model to|Set model to)\s+([^\r\n(]+?)(?:\s*\([^)]*\))?\s*$/im.exec(tail);
  const agyFooter = /(Gemini\s+4\s+(?:Neon|Carbon|Argon|Hydrogen)|Gemini\s+3\.8\s+Flash|Claude\s+(?:Opus|Sonnet)\s+5\.5|GPT-OSS\s*120B|Orchestrator(?:\s*\((?:Neon|Carbon|Argon)\))?)(?:\s*[·|]\s*(low|medium|high|xhigh|max))?\s*$/im.exec(footer);
  const codexFooter = /(?:^|\s)(gpt-[\w.-]*[a-z0-9]|o[1-9][\w.-]*[a-z0-9])(?:\s+(low|medium|high|xhigh|max|ultra))?\s*·\s*(?:[A-Za-z]:[\\/]|~|\/|\d+%|full\s+access|read-only|workspace-write)/im.exec(footer);
  const claudeFooter = /(?:^|\s|\|)(claude-[\w.-]*[a-z0-9]|opus(?:\s+[\d.]+)?|sonnet(?:\s+[\d.]+)?|haiku(?:\s+[\d.]+)?)(?:\s+(low|medium|high|xhigh|max|ultra))?(?=\s*[·|]|\s*$)/im.exec(footer);
  const genericFooter = /(?:^|\s|\|)(claude-[\w.-]*[a-z0-9]|gpt-[\w.-]*[a-z0-9]|o[1-9][\w.-]*[a-z0-9]|gemini-[\w.-]*[a-z0-9])(?:\s+(low|medium|high|xhigh|max|ultra))?(?=\s*[·|])/im.exec(footer);

  if (agent === 'agy') {
    if (agyFooter) {
      rawModel = agyFooter[1];
      rawEffort = agyFooter[2] || '';
    }
  } else if (agent === 'codex') {
    if (codexSet) {
      rawModel = codexSet[1];
    } else if (codexFooter) {
      rawModel = codexFooter[1];
      rawEffort = codexFooter[2] || '';
    }
  } else if (agent === 'claude') {
    if (claudeParen) {
      rawModel = claudeParen[1];
      rawEffort = claudeParen[2] || '';
    } else if (claudeSet) {
      rawModel = claudeSet[1];
      rawEffort = claudeSet[2] || '';
    } else if (claudeFooter) {
      rawModel = claudeFooter[1];
      rawEffort = claudeFooter[2] || '';
    }
  } else {
    if (claudeParen) { rawModel = claudeParen[1]; rawEffort = claudeParen[2] || ''; }
    else if (claudeSet) { rawModel = claudeSet[1]; rawEffort = claudeSet[2] || ''; }
    else if (codexSet) { rawModel = codexSet[1]; }
    else if (agyFooter) { rawModel = agyFooter[1]; rawEffort = agyFooter[2] || ''; }
    else if (codexFooter) { rawModel = codexFooter[1]; rawEffort = codexFooter[2] || ''; }
    else if (genericFooter) { rawModel = genericFooter[1]; rawEffort = genericFooter[2] || ''; }
  }

  if (agent !== 'agy') {
    const effMatch = /(?:reasoning\s*effort|effort)\s*(?:set\s*to|changed\s*to)\s*(low|medium|high|xhigh|max|ultra)\b/i.exec(tail);
    if (effMatch) rawEffort = effMatch[1].toLowerCase();
  }

  const norm = normalizeDetectedModelEffort(rawModel, rawEffort, agent);
  const model = norm.model;
  const effort = norm.effort;
  const modelReset = norm.resetDefault;

  // Detect interactive question / selection prompt (must have an explicit CLI selection/confirmation hint, never plain numbered lists)
  let prompt = null;
  const lastLine = lines[lines.length - 1] || '';
  const hasMenuHint = /Enter to (?:select|confirm)|Use arrow keys|arrow keys to select|Type something\.|Do you want to (?:proceed|make this edit|create|allow|run)\?/i.test(tail)
    || (/Esc to (?:cancel|deny|reject)/i.test(lastLine) && /Enter\b/i.test(lastLine));
  const optionLines = lines.slice(-14).filter((l) => /^[>❯›●]?\s*\d+[.)]\s+\S/.test(l));
  const hasMarkedOption = optionLines.some((l) => /^[❯›●]\s*\d+[.)]\s+\S/.test(l));
  if (hasMenuHint && (optionLines.length >= 2 || /Do you want to proceed\?/i.test(tail)) && (hasMarkedOption || /Enter to (?:select|confirm)|Do you want to proceed\?/i.test(tail))) {
    const selected = optionLines.find((l) => /^[❯›●]/.test(l)) || optionLines[0] || '';
    const firstOptIdx = optionLines.length ? lines.lastIndexOf(optionLines[0]) : -1;
    const questionLine = firstOptIdx > 0
      ? lines.slice(Math.max(0, firstOptIdx - 4), firstOptIdx).reverse().find((l) => /\?|:$|Select|Choose|선택|질문|진행/i.test(l) && !/^[─━═╭╰│]/.test(l)) || ''
      : (lines.slice(-10).find((l) => /Do you want to proceed\?|\?$/.test(l)) || '');
    if (optionLines.length || questionLine) {
      prompt = {
        question: questionLine.replace(/^[│┃\s]+/, '').trim().slice(0, 240),
        options: optionLines.map((l) => l.replace(/^[>❯›●]\s*/, '').trim()).slice(0, 6),
        selected: selected.replace(/^[>❯›●]\s*/, '').trim().slice(0, 160),
      };
    }
  }

  return { mode, model, effort, modelReset, prompt };
}

/**
 * Monitors live terminal screens and user inputs to record mode/model/effort changes
 * and interactive question/selection answers into the term event store.
 */
function createTermScreenMonitor({ store, stripAnsi, readTerm, agentOf, getSessionId, onMetaChange }) {
  const timers = new Map();

  function inspect(t) {
    if (!t || t.exited !== null) return;
    const agent = agentOf(t);
    if (!agent) return;
    const raw = readTerm(t, 28).join('\n');
    const clean = stripAnsi ? stripAnsi(raw) : raw;
    const st = parseTerminalScreenState(clean, agent);

    if (st.prompt) {
      t._pendingPrompt = { ...st.prompt, seenAt: Date.now() };
    } else if (t._pendingPrompt && Date.now() - t._pendingPrompt.seenAt > 15000) {
      t._pendingPrompt = null;
    }

    const spawnedAt = t.meta?.spawnedAt || 0;
    const settled = Date.now() - spawnedAt > 2500;
    const firstSeen = !t._lastScreenState;
    if (firstSeen) {
      t._lastScreenState = {
        mode: t.meta?.mode || '',
        model: t.meta?.model || '',
        effort: t.meta?.effort || '',
      };
    }

    if (!settled) {
      if (st.mode) t._lastScreenState.mode = st.mode;
      if (st.model) t._lastScreenState.model = st.model;
      if (st.effort) t._lastScreenState.effort = st.effort;
      if (onMetaChange && (st.mode || st.model || st.effort)) {
        onMetaChange(t, { mode: t._lastScreenState.mode, model: t._lastScreenState.model, effort: t._lastScreenState.effort });
      }
      return;
    }

    const hadPriorModel = !!t._lastScreenState.model;
    const changes = [];
    let silentSync = false;
    if (st.mode && st.mode !== t._lastScreenState.mode) {
      t._lastScreenState.mode = st.mode;
      if (!firstSeen) changes.push(`모드: ${st.mode}`);
      else silentSync = true;
    }
    if (st.modelReset && t._lastScreenState.model !== '') {
      t._lastScreenState.model = '';
      changes.push('모델: CLI 기본값');
    } else if (st.model && st.model !== t._lastScreenState.model) {
      t._lastScreenState.model = st.model;
      if (!firstSeen || hadPriorModel) changes.push(`모델: ${st.model}`);
      else silentSync = true;
    }
    if (st.effort && st.effort !== t._lastScreenState.effort) {
      t._lastScreenState.effort = st.effort;
      if (!firstSeen || hadPriorModel) changes.push(`추론: ${st.effort}`);
      else silentSync = true;
    }

    if (changes.length || silentSync) {
      const sid = getSessionId ? getSessionId(t) : (t.meta?.sessionId || null);
      if (onMetaChange) onMetaChange(t, { mode: t._lastScreenState.mode, model: t._lastScreenState.model, effort: t._lastScreenState.effort });
      if (changes.length) {
        store.record({
          termId: t.id,
          sessionId: sid,
          agent,
          kind: 'setting',
          role: 'assistant',
          text: `⚙ [터미널 변경] ${changes.join(' · ')}`,
        });
      }
    }
  }

  function scheduleInspect(t, delay = 350) {
    if (!t) return;
    if (timers.has(t.id)) clearTimeout(timers.get(t.id));
    timers.set(t.id, setTimeout(() => {
      timers.delete(t.id);
      inspect(t);
    }, delay));
  }

  function onOutput(t) {
    scheduleInspect(t, 400);
  }

  function onInput(t, data) {
    if (!t || data == null) return;
    const s = String(data);
    const agent = agentOf(t);
    if (!agent) return;

    // Inspect immediately before submit if there's a pending interactive prompt
    if (t._pendingPrompt && (/[\r\n]/.test(s) || /^[1-9]$/.test(s.trim()))) {
      inspect(t);
      const p = t._pendingPrompt;
      if (p) {
        let chosen = p.selected;
        const num = /^[1-9]$/.exec(s.trim());
        if (num && p.options?.length) {
          const hit = p.options.find((o) => o.startsWith(`${num[0]}.`) || o.startsWith(`${num[0]})`));
          if (hit) chosen = hit;
        }
        const sid = getSessionId ? getSessionId(t) : (t.meta?.sessionId || null);
        if (p.question) {
          store.record({ termId: t.id, sessionId: sid, agent, kind: 'question', role: 'assistant', text: `❓ ${p.question}${p.options?.length ? ` [${p.options.join(' / ')}]` : ''}` });
        }
        if (chosen) {
          store.record({ termId: t.id, sessionId: sid, agent, kind: 'selection', role: 'user', text: `✓ [터미널 선택] ${chosen}` });
        }
        t._pendingPrompt = null;
      }
    }

    // Mode toggle (Shift+Tab: \x1b[Z) or slash command submit triggers quick follow-up checks
    if (s.includes('\x1b[Z') || /[\r\n]/.test(s)) {
      setTimeout(() => inspect(t), 250);
      setTimeout(() => inspect(t), 900);
    }
  }

  return { onOutput, onInput, inspect };
}

module.exports = { createTermEventStore, createTermScreenMonitor, parseTerminalScreenState };
