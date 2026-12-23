'use strict';
const { progressStore } = require('./chat-progress-store');
const { progressRun } = require('./chat-progress-run');
const { sessionRule } = require('./chat-progress-session');
const { newRequest, settled, transition } = require('./chat-progress-state');
const { eligible, context, resolve } = require('./chat-progress-context');

// Newest first. Preserve the underlying attempts for transcript reconciliation.
function requests(rows) {
  const visible=[], latest=new Map();
  for(const {candidate,source,...row} of rows) {
    if(row.channel==='terminal' && typeof source==='string' && source) {
      const key=row.agent+'\n'+source;
      const next=latest.get(key);
      if(next && row.status==='failed') {
        (next.previousAttempts ||= []).unshift({startedAt:row.startedAt,status:row.status,history:row.history});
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
    const recent = book?.enabled ? requests(book.recent) : [];
    const current = recent.find(r=>r.requestId===book.currentId && !r.endedAt);
    const doc = recent.length ? hub.index?.get?.(key) : null;
    for (const usage of doc?._smartUsage || []) {
      const request = recent.find(r=>r.requestId===usage.id);
      if (request) request.usage={tokens:usage.tokens,usd:usage.usd};
    }
    if (current && doc?._smart?.id && doc._smart.id===current.requestId && doc._work &&
        (!doc._smart.turn || doc._smart.turn===doc._codexTurn)) {
      const {plan,contextPct,calls=[],checks=[]}=doc._work;
      current.activity={plan,contextPct,testing:calls.filter(c=>c.command).length,
        checks:checks.map(({count,failed,failedCount,passedCount,durationMs})=>({count,failed,failedCount,passedCount,durationMs}))};
    }
    return {available:true, ...(rollback?{replaced:true}:{}), key, enabled:!!book?.enabled, recent, currentId:book?.enabled ? book.currentId : undefined, updatedAt:book?.updatedAt || 0};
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
