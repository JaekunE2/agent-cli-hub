'use strict';
const { progressStore } = require('./chat-progress-store');
const { progressRun } = require('./chat-progress-run');
const { sessionRule } = require('./chat-progress-session');
const { newRequest, settled, transition } = require('./chat-progress-state');
const { eligible, context, resolve } = require('./chat-progress-context');

// Newest first. Preserve the underlying attempts for transcript reconciliation.
function requests(rows,usage=[]) {
  const byId=new Map(usage.map(({id,tokens,usd})=>[id,{tokens,usd}]));
  const visible=[], latest=new Map();
  for(const {candidate,source,...row} of rows) {
    if(byId.has(row.requestId))row.usage=byId.get(row.requestId);
    if(row.channel==='terminal' && typeof source==='string' && source) {
      const key=row.agent+'\n'+source;
      const next=latest.get(key);
      if(next && row.status==='failed') {
        const {requestId,startedAt,endedAt,status,history,reason,usage}=row;
        (next.previousAttempts ||= []).unshift({requestId,startedAt,endedAt,status,history,reason,usage});
        continue;
      }
      latest.set(key,row);
    }
    if(candidate && !settled(row))row.confirming=true;
    visible.push(row);
  }
  return visible;
}

function createChatProgress(hub) {
  const store = progressStore(hub);
  const checked=new WeakSet();
  function recoverSkipped(book,term){
    const receipt=term?.meta?.queuedChatReceipt;
    if(!book?.enabled||receipt?.state!=='skipped')return;
    const row=book.recent.find(item=>item.requestId===book.currentId);
    if(!row||row.status!=='failed'||row.agent!=='codex'||row.source!==receipt.id)return;
    terminal.skipped(term,receipt.id);
    if(book.currentId!==row.requestId||checked.has(row)||row.reason)return;
    // Legacy indexes already consumed the late reports. Re-read this session once.
    const doc=hub.index?.get?.(book.key);
    if(!doc?.file||!hub.index.updateFile||doc.agent!=='codex')return;
    checked.add(row);
    void hub.index.updateFile(doc.file,{recoverProgress:book.key}).catch(()=>checked.delete(row));
  }
  function view(input, enabled) {
    const target = resolve(hub,store,input);
    if (!target) return { available:false };
    const {key,term} = target;
    const book = enabled===true ? store.get(key,true) : store.active(key);
    let rollback;
    if (book && enabled !== undefined && book.enabled !== enabled) {
      if(enabled)rollback=store.reserve(key);
      const rule=book.rule;
      book.enabled = enabled;
      delete book.rule;
      if (term) book.termId = String(term.id);
      try { store.save(book,true); }
      catch (error) { book.enabled = !enabled; book.rule=rule; rollback?.(); throw error; }
    }
    recoverSkipped(book,term||hub.terms?.get(book?.termId));
    const doc = book?.enabled ? hub.index?.get?.(key) : null;
    const recent = book?.enabled ? requests(book.recent,doc?._smartUsage) : [];
    const goal = require('./chat-progress-goal').goalRow(doc,recent[0]);
    if(goal) recent.unshift(goal);
    let currentId=goal?.requestId || book?.currentId;
    const attempt=recent.find(r=>r.requestId===currentId);
    // Only a fresh progress report can take display priority over a delivery timeout.
    // Keep the saved request and its ID intact for retries and late acknowledgements.
    if(attempt?.agent==='codex' && attempt.channel==='terminal' && attempt.status==='failed' &&
       attempt.reason==='delivery' && !attempt.history.length) {
      const active=recent.find(r=>r.agent==='codex' && r.channel==='terminal' && !settled(r) &&
        r.history.at(-1)?.at >= attempt.endedAt);
      if(active) currentId=active.requestId;
    }
    const current = recent.find(r=>r.requestId===currentId && !r.endedAt);
    if (current && !goal) require('./chat-progress-activity').attach(doc,current);
    if (current && doc?._work && (goal || (doc._smart?.id===current.requestId &&
        (!doc._smart.turn || doc._smart.turn===doc._codexTurn)))) {
      const {plan,contextPct,calls=[],checks=[]}=doc._work;
      current.activity={plan,contextPct,...(doc._work.moreChecks&&{moreChecks:true}),testing:calls.filter(c=>c.command).length,
        checks:require('./check-metrics').checkSummary(checks)};
    }
    return {available:true, ...(rollback?{replaced:true}:{}), key, enabled:!!book?.enabled, recent,
      ...(book?.enabled && book.timings?.length && current ? {timings:book.timings.filter(t=>t.agent===current.agent&&t.channel===(goal?'terminal':current.channel))}:{}),
      currentId:book?.enabled ? currentId : undefined, storeUpdatedAt:book?.updatedAt || 0,
      updatedAt:Math.max(book?.updatedAt || 0,goal?.changedAt || goal?.endedAt || goal?.activityAt || goal?.startedAt || 0)};
  }
  function start({sessionId, term, agent, channel, source, continuation = false, chat}) {
    const key = context(hub,store,term,sessionId);
    const book = store.get(key);
    if (!book || !eligible(hub,key,term)) return;
    if (term) book.termId = String(term.id);
    if (!book.enabled) {
      if (book.currentId) { book.currentId = null; store.save(book); }
      return;
    }
    if (continuation) {
      const prev = book.recent.find(item => item.channel === channel && !settled(item));
      if (!prev) return;
      const run = progressRun(book,prev,store.save,sessionRule(hub,book,prev,term,chat));
      run.state('running');
      return run;
    }
    const row = newRequest(agent, channel, source);
    const rule = sessionRule(hub,book,row,term,chat);
    // A second Codex prompt can steer the same running turn. Only a confirmed
    // interruption is a stop. Bound unfinished records if the CLI has no transcript.
    if (channel === 'terminal') for (const [i,other] of book.recent.entries()) {
      if (other.channel === channel && !settled(other) && (agent !== 'codex' || i >= 14))
        transition(other,'unverified');
    }
    book.currentId = row.requestId;
    book.recent.unshift(row);
    store.save(book);
    return progressRun(book,row,store.save,rule);
  }
  const terminal = require('./chat-progress-terminal')(hub,store,start);
  return { view, start, ...terminal, drop:store.drop };
}
module.exports = { createChatProgress };
