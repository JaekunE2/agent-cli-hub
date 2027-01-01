'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({dir,work,h,post,q,id,sid,wait,board,overview})=>{
  a.match(path.basename(dir),/^native-launch-/);
  a.equal(work,path.join(dir,'original'));
  a.equal((await overview()).features.freshProjectRetry,true);
  // Complete the fixture CLI normally, leaving its card available for a manual retry.
  const done=path.join(work,'mock-complete');
  const complete=async term=>{
    fs.writeFileSync(done,'',{flag:'wx'});
    await wait(async()=>(await overview()).terms.some(t=>t.id===term&&t.exited!=null));
    fs.unlinkSync(done);
  };
  await complete(id);
  const card=(await board()).tasks[0];
  a.equal(card.stage,'doing');
  a.equal(card.lastRun.termId,id);
  const retry=(previousTerm,status)=>post('/start',{projectId:q.id,taskId:card.id,
    retry:true,freshContext:true,previousTerm},status);
  await retry('stale',409);
  a.deepEqual((await board()).sessionIds,[sid]);
  const pair=await Promise.all([retry(id),retry(id)]);
  const next=pair[0].id;
  a.notEqual(next,id);
  a.equal(pair[1].id,next);
  a.equal(pair.filter(r=>r.alreadyRunning).length,1);
  const read=name=>fs.readFileSync(path.join(work,name),'utf8');
  await wait(()=>fs.existsSync(path.join(work,next+'.result')));
  const fresh=JSON.parse(read(next+'.result')).sid;
  a.notEqual(fresh,sid);
  await wait(async()=>(await board()).tasks[0].lastSessionId===fresh);
  const p=await board();
  a.equal(p.tasks[0].lastRun.termId,next);
  a.deepEqual(p.sessionIds,[sid,fresh]);
  a.deepEqual(p.sessionRuns.map(r=>[r.taskId,r.sessionId]),[[card.id,sid],[card.id,fresh]]);
  a.deepEqual((await overview()).terms.filter(t=>t.exited===null).map(t=>t.id),[next]);
  a.doesNotMatch(read(next+'.args'),/\bresume\b/);
  for(const [term,session] of [[id,sid],[next,fresh]]){
    const lines=read(term+'.inputs').trim().split('\n');
    a.equal(lines.length,1);
    a.match(require('./native-project-unwrap.cjs')(dir,JSON.parse(lines[0])),/card a.*check only.*읽기 전용/s);
    const history=await h.api('transcript?id='+session);
    a.equal(history.status,200);
    a.equal((await history.json()).messages.filter(m=>m.role==='user').length,1);
  }
  await complete(next);
  await retry(id,409);
  a.deepEqual((await board()).sessionIds,[sid,fresh]);
  console.log('PASS stale project retry blocked, one new conversation on double click, both histories retained');
};
