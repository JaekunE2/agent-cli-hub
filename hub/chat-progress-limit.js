'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {readJsonSafe,writeJsonAtomic}=require('./vault-formats');
const {settled}=require('./chat-progress-state');
const historyLimit=3;

// Preserve only timing metadata when an older task leaves the visible history.
function mergeTimings(a=[],b=[]){
  const samples=new Map();
  for(const t of [...a,...b])samples.set([t.agent,t.channel,t.startedAt,t.endedAt].join('/'),t);
  return [...samples.values()].sort((x,y)=>y.endedAt-x.endedAt).slice(0,21);
}
function timing(row){
  if(row.status!=='done'||row.partialWaits||!Array.isArray(row.waits)||row.previousAttempts?.length)return;
  const {agent,channel,startedAt,endedAt}=row;
  if(!Number.isFinite(startedAt)||!Number.isFinite(endedAt))return;
  let until=startedAt,waitMs=0;
  for(const w of [...row.waits].sort((a,b)=>a.start-b.start)){
    const end=Math.min(endedAt,w.end);
    waitMs+=Math.max(0,end-Math.max(until,w.start));
    until=Math.max(until,end);
  }
  const phase=row.history?.[0]?.message?.match(/^\[(Analysis|Build|Design|Test|Task|Follow-up|Summary)\]/i)?.[1].toLowerCase();
  if(endedAt-startedAt>waitMs)return {agent,channel,startedAt,endedAt,waitMs,phase};
}

// Mirror progressGroups: steering and retries belong to the same task.
function trimHistory(book){
  if(book.recent.length<=historyLimit)return false;
  const seen=new Set();
  let newer,group=1;
  const kept=book.recent.filter((row,index)=>{
    const source=row.channel==='terminal'&&row.source&&row.agent+'\n'+row.source;
    const retry=source&&row.status==='failed'&&seen.has(source);
    if(source)seen.add(source);
    if(!retry){
      const closed=row.status==='done'&&row.percent===100 ||
        (row.status==='answered'||row.status==='unverified'&&row.reason==='report')&&row.endedAt!=null;
      if(newer&&closed&&!(row.endedAt>newer.startedAt))group++;
      newer=row;
    }
    return group<=historyLimit&&index<15 || !settled(row)&&row.status!=='answered' ||
      row.requestId!=null&&row.requestId===book.currentId;
  });
  if(kept.length===book.recent.length)return false;
  const dropped=book.recent.filter(r=>!kept.includes(r));
  const failed=new Set(book.recent.filter(r=>r.status==='failed'&&r.source).map(r=>r.agent+'\n'+r.source));
  const extra=dropped.filter(r=>!failed.has(r.agent+'\n'+r.source)).map(timing).filter(Boolean);
  if(extra.length)book.timings=mergeTimings(book.timings,extra);
  book.recent=kept;
  return true;
}

function progressLimit(dir,file,memory,save){
  // Old versions enabled any number of sessions. Do not delete their transcripts.
  function restore(){
    if(!fs.existsSync(dir))return;
    const keep=[];
    for(const name of fs.readdirSync(dir)){
      if(!/^[a-f0-9]{64}\.json$/.test(name))continue;
      const book=readJsonSafe(path.join(dir,name));
      if(!book||typeof book.key!=='string'||!Array.isArray(book.recent)||
        book.recent.some(row=>!row||typeof row!=='object')||path.basename(file(book.key))!==name)continue;
      if(trimHistory(book)){
        try{writeJsonAtomic(file(book.key),book)}
        catch(e){console.warn('SMART history cleanup failed',e.code)}
      }
      if(!book.enabled)continue;
      keep.push(book);
    }
    return keep;
  }
  function reserve(){
    return;
  }
  return {restore,reserve};
}
module.exports={progressLimit,trimHistory,mergeTimings};
