'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
const {randomUUID}=require('node:crypto');
const other=randomUUID();
exports.seed=(dir,work,sid)=>{
  const row=(id,sessionId,meta={})=>({id,sessionId,meta:{cmd:'codex.exe',sessionId,spawnedAt:10,
    cwd:work,args:['unsafe-original-prompt'],envFlags:{example:'ignore'},hibernation:{sessionId},...meta}});
  const terms=[row(119,sid),row('120',sid,{serviceTier:'fast',model:'gpt-5.4',effort:'high'}),{...row('121',other,{hibernation:null,serviceTier:'unknown'}),quiet:true,resumeOnDemand:true},
    row('122',randomUUID(),{operator:true}),row('123',randomUUID(),{queuedChat:[{text:'keep'}]}),
    row('124',randomUUID(),{projectTask:{runId:'active'}}),{...row('125',randomUUID()),busy:true}];
  fs.writeFileSync(dir+'/terms-state-0.json',JSON.stringify({termSeq:126,savedAt:new Date().toISOString(),terms}));
  fs.writeFileSync(dir+'/codex.cmd','@echo off\r\necho failed >> resume.log\r\nexit /b 5\r\n');
};
exports.check=async({dir,work,sid,post,terms,pty,h})=>{
  const file=dir+'/data/terms-sleep-0.json';
  const saved=()=>JSON.parse(fs.readFileSync(file,'utf8')).terms;
  const rows=await terms();
  a.deepEqual(rows.map(t=>t.id),['120','121']);
  a.equal(rows[0].meta.hibernation.sessionId,sid);
  a.equal(rows[0].meta.serviceTier,'fast');
  a.equal(saved().find(t=>t.id==='120').serviceTier,'fast');
  a.equal(rows[1].meta.serviceTier,undefined);
  a.ok(rows.every(t=>t.pid===0&&t.exited===0));
  a.equal(fs.existsSync(work+'/resume.log'),false);
  a.doesNotMatch(JSON.stringify(saved()),/unsafe-original-prompt|envFlags/);
  await pty('lifecycle',{op:'restore',hostPid:h.id.ptyPid,id:'restore',term:saved()});
  a.deepEqual(await terms(),rows);
  await post('wake',{id:'120',startedAt:rows[0].startedAt},409);
  const retry=(await terms())[0];
  a.equal(retry.meta.hibernation.sessionId,sid);
  a.equal(retry.meta.serviceTier,'fast');
  a.equal(retry.meta.model,'gpt-5.4');a.equal(retry.meta.effort,'high');
  a.equal(retry.exited,0);
  a.ok(retry.startedAt>rows[0].startedAt);
  a.equal(fs.readFileSync(work+'/resume.log','utf8').trim(),'failed');
  a.equal(saved().length,2);
  await post('close',{id:'120',startedAt:retry.startedAt});
  a.deepEqual(saved().map(t=>t.id),['121']);
  a.equal(JSON.parse(fs.readFileSync(dir+'/terms-state-0.json','utf8')).terms.length,7);
  await require('./native-lifecycle-checkpoint.cjs')({dir,pty,h,saved});
  await require('./native-lifecycle-recovery-agy.cjs')({dir,work,post,terms,pty,h});
  const target=(await terms()).find(t=>t.id==='121');
  const changed='{"external":"do-not-overwrite"}';
  fs.writeFileSync(file,changed);
  await post('close',{id:target.id,startedAt:target.startedAt});
  a.equal(fs.readFileSync(file,'utf8'),changed);
  const db=new (require('node:sqlite').DatabaseSync)(dir+'/data/terms-sleep-0.sqlite3',{readOnly:true});
  try{
    const {body}=db.prepare('SELECT body FROM checkpoint WHERE id=1').get();
    a.ok(JSON.parse(body).terms.every(t=>t.id!=='121'));
  }finally{db.close()}
};
