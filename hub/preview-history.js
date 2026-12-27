'use strict';
const path=require('node:path');
const fs=require('node:fs');
const {createHash,randomUUID}=require('node:crypto');
const {readJsonSafe,writeJsonAtomic}=require('./vault-formats');

const key=(root,b)=>createHash('sha256').update(JSON.stringify(b.appId ? [root,'app',b.appId] : b.scheduleRunId ? [root,'schedule',b.sid,b.scheduleRunId] : [root,String(b.term||''),String(b.startedAt||''),
  b.sid,b.project,b.task,b.candidate])).digest('hex');

module.exports=function history(baseDir) {
  const dir=path.join(baseDir,'data','preview-history');
  const recipes=require('./preview-replay')();
  const file=k=>path.join(dir,k+'.json');
  const list=k=>readJsonSafe(file(k),[]) || [];
  const reports=k=>list(k).map(row=>({...row,replayable:recipes.available(k,row.id)}));
  function replay(k,b) {
    if(!list(k).some(row=>row.id===b.id))throw Error('해당 작업의 화면 기록을 찾을 수 없습니다.');
    return recipes.read(k,b.id,b.dynamic);
  }
  function save(run,results) {
    // One interactive browser can produce multiple independent checks in a single video.
    const id=run.scope?.op==='open'?randomUUID():run.id;
    const summary={id,...(run.video && {videoId:run.id}),at:Date.now(),entry:run.site.entry,dynamic:!!run.site.dynamic,replayOf:run.replayOf,passed:results.length===2 && results.every(r=>r.passed),assisted:!!run.assisted,video:false,
      devices:results.map(({device,width,height,passed,error,incidents,network,overflow,elapsedMs})=>({device,width,height,passed,error,incidents,network,overflow,elapsedMs}))};
    writeJsonAtomic(file(id),{key:run.key,results});
    writeJsonAtomic(file(run.key),[summary,...list(run.key).filter(row=>row.id!==id)]);
    recipes.save({...run,id});
    return {...summary,replayable:recipes.available(run.key,id)};
  }
  function video(run) {
    if(!run.video) return;
    const rows=list(run.key);
    const saved=rows.filter(r=>r.videoId===run.id || r.id===run.id);
    for(const row of saved)row.video=true;
    if(!saved.length && run.scope?.op==='open') {
      rows.unshift({id:run.id,videoId:run.id,video:true,videoOnly:true,at:Date.now(),entry:run.site.entry,devices:[]});
    }
    writeJsonAtomic(file(run.key),rows);
  }
  function remove(k,id,runs) {
    const rows=list(k),row=rows.find(item=>item.id===id);
    const uuid=value=>typeof value==='string' && /^[a-f0-9-]{36}$/.test(value);
    if (!row || !uuid(id)) throw Error('해당 작업의 화면 기록을 찾을 수 없습니다.');
    const videoId=row.videoId || row.id;
    if (runs.has(videoId)) throw Error('녹화를 종료한 뒤 삭제하세요.');
    if (!row.videoOnly && readJsonSafe(file(id),null)?.key!==k) throw Error('기록이 변경되었습니다.');
    const rest=rows.filter(item=>item.id!==id);
    if (row.video && uuid(videoId) && !rest.some(item=>(item.videoId || item.id)===videoId)) {
      fs.rmSync(path.join(baseDir,'data','preview-videos',videoId+'.webm'),{force:true});
    }
    if (!row.videoOnly) fs.unlinkSync(file(id));
    writeJsonAtomic(file(k),rest);
  }
  function get(k,id) {
    const row=id && list(k).find(row=>row.id===id);
    if(!row) throw Error('해당 작업의 화면 기록을 찾을 수 없습니다.');
    if(row.videoOnly) return {results:[]};
    const data=readJsonSafe(file(id),null);
    if(data?.key!==k) throw Error('기록이 변경되었습니다.');
    return {results:data.results};
  }
  return {key,list:reports,save,video,get,replay,remove};
};
