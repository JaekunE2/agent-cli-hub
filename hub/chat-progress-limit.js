'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {readJsonSafe,writeJsonAtomic}=require('./vault-formats');
const {settled}=require('./chat-progress-state');
const historyLimit=3;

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
module.exports={progressLimit,trimHistory};
