'use strict';
const fs=require('node:fs');
module.exports=({dir,a,t,file,name})=>{
  const db=JSON.parse(fs.readFileSync(dir+'/data/projects.json','utf8'));
  const p=db.projects.find(v=>v.id==='demo');
  const card=p.tasks.find(v=>v.id===name),run=card.lastRun;
  const {sid}=JSON.parse(fs.readFileSync(file+'.result'));
  a.ok(card.lastSessionId===sid&&t.lastSessionId===sid&&card.termId===run.termId);
  a.ok(db.links.demo.ids.includes(sid)&&db.links.demo.tasks[sid]===name);
  a.ok(run.runId&&card.handoff.runId===run.runId&&run.automatic);
  a.ok(Number.isSafeInteger(run.startedAt)&&run.startedAt<=run.endedAt);
  a.ok(run.endedAt===Number(fs.readFileSync(file+'.answered','utf8')));
  a.equal(card.handoff.history.at(-1).phase,'received');
  a.ok(card.handoff.history.at(-1).at>=run.endedAt);
  a.ok(card.lastOutput.includes('fixture-only')&&card.lastOutput.includes('UnitFixture'));
  console.log('Verified current CLI binding and final timestamp',name,{
    taskOutputTimestamp:Object.hasOwn(card,'lastOutputAt'),
    runOutputTimestamp:Object.hasOwn(run,'lastOutputAt'),
    sessionOnRun:Object.hasOwn(run,'sessionId')
  });
};
