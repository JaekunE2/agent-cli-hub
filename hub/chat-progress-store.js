'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { readJsonSafe, writeJsonAtomic } = require('./vault-formats');
const {progressLimit,trimHistory}=require('./chat-progress-limit');
const { settled, transition } = require('./chat-progress-state');

function progressStore(hub) {
  const dir = path.join(hub.baseDir, 'data', 'chat-progress');
  const file = key => path.join(dir, createHash('sha256').update(key).digest('hex')+'.json');
  const memory = new Map();
  const limit=progressLimit(dir,file,memory,save);
  let restored=false;
  function retain(book){
    // Provider callbacks hold this exact object until completion. Terminal
    // reports carry a request ID and can reload archived records on demand.
    if(book.enabled||book.recent.some(row=>row.channel!=='terminal'&&!settled(row)))
      memory.set(book.key,book);
    else memory.delete(book.key);
  }
  function save(book, required = false) {
    book = book.linked || book;
    if (book.dropped) return;
    trimHistory(book);
    book.updatedAt = Math.max(Date.now(),(book.updatedAt || 0)+1);
    try { writeJsonAtomic(file(book.key), book); }
    catch (error) {
      if (required) throw error;
      console.warn('Chat progress save failed',error.code);
    }
    retain(book);
    try { hub.publishEvent?.('chat-progress', { sessionId:book.key, termId:book.termId, revision:book.updatedAt }); }
    catch {} // A closed event stream cannot fail the user's turn.
  }
  function active(key){
    if(!restored){
      const keep=limit.restore()||[];
      restored=true;
      for(const book of keep)load(book);
    }
    return memory.get(key);
  }
  function get(key, create = false) {
    if (!key) return;
    const cached=active(key);
    if(cached)return cached;
    const saved = fs.existsSync(file(key)) && readJsonSafe(file(key));
    const book = saved?.key === key && Array.isArray(saved.recent) ? saved
      : create ? {key, enabled:false, recent:[]} : null;
    return book&&load(book);
  }
  function load(book){
    const key=book.key;
    retain(book);
    // In-process provider calls cannot survive a Hub restart. PTY sessions can.
    let changed = trimHistory(book);
    for (const row of book.recent) {
      if (row.channel !== 'terminal' && !settled(row) && !(row.status === 'waiting' &&
        hub.structuredChat?.load(key)?.pendingQuestions?.length)) changed = transition(row,'stopped') || changed;
    }
    if (changed) save(book);
    return book;
  }
  function bind(old, sid) {
    if (!old || !sid || sid === old) return;
    const book = get(old);
    if (!book) return;
    const existing = get(sid);
    if (existing) {
      const rows = [...book.recent,...existing.recent].sort((a,b)=>b.startedAt-a.startedAt);
      existing.recent = rows;
      if(book.timings)existing.timings=require('./chat-progress-limit').mergeTimings(existing.timings,book.timings);
      existing.currentId = rows[0]?.requestId;
      if (rows[0] === book.recent[0] && rows.length) existing.rule = book.rule;
      if (book.currentId || book.updatedAt >= existing.updatedAt) existing.enabled = book.enabled;
      existing.termId = book.termId;
      book.linked = existing; // Pending delivery callbacks still reference the provisional book.
    } else {
      book.key = sid;
      memory.set(sid,book);
    }
    memory.delete(old);
    try {
      save(book,true);
      fs.rmSync(file(old), {force:true});
    } catch (error) { console.warn('Chat progress link failed',error.code); }
  }
  function drop(key) {
    const book = memory.get(key);
    memory.delete(key);
    if (book) book.dropped = true;
    try { fs.rmSync(file(key), {force:true}); } catch {}
  }
  return { get, active, save, bind, drop, memory, reserve:limit.reserve };
}
module.exports = { progressStore };
