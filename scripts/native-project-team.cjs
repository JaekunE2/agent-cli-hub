'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
module.exports=async({dir,work,h,card,post,wait,overview})=>{
  a.match(path.basename(dir),/^native-launch-/);
  const cli=path.join(work,'native-binding-cli.cjs');
  const body=fs.readFileSync(cli,'utf8')
    .replace("'+tag+'","'+(tag||'1234567890abcdef12345678')+'")
    .replace("if(text.startsWith('reconnect ')){","if(text.includes('[Hub 자동 복구]')){")
    .replace("if(fs.existsSync('mock-complete'))","if(fs.existsSync(id+'.testFailure'))process.exit(7);if(fs.existsSync('mock-complete'))");
  fs.writeFileSync(cli,body);
  const cmd=dir+'/codex.cmd';
  fs.writeFileSync(cmd,fs.readFileSync(cmd,'utf8').replace('exit /b','if exist %ACH_TERM_ID%.testFailure exit /b 7\r\nexit /b'));
  const {project:p}=await post('',{name:'recovery',cwd:work,agent:'codex',termIds:[],maxConcurrent:1,
    autopilot:true,tasks:[card('a',{writePaths:[]})]});
  const url='/'+p.id+'/collab';
  const read=()=>JSON.parse(fs.readFileSync(dir+'/data/projects.json')).projects[0].tasks[0];
  const room=async()=>await(await h.api('projects'+url)).json();
  await wait(()=>!!read().lastSessionId);
  const {lastSessionId:sid,lastRun:r}=read();
  const first=work+'/'+r.termId;
  const input=JSON.parse(fs.readFileSync(first+'.inputs','utf8').trim());
  a.equal(r.promptDigest,require('node:crypto').createHash('sha256').update(input.replace(/\r\n/g,'\n').trim()).digest('hex'));
  await post(url+'/wake',{scope:'project',enabled:true});
  await post(url+'/wake',{scope:'recovery',enabled:true});
  fs.writeFileSync(first+'.testFailure','');
  await wait(()=>!!read().lastRun.crashAt).catch(async err=>{
    const {reviewStatus,stage,reviewNote}=read();
    const info=(await overview()).terms.map(({exited,status,turnAborted,turnStoppedAt,queuedChatCount})=>
      ({exited,status,turnAborted,turnStoppedAt,queuedChatCount}));
    throw Error(JSON.stringify({reviewStatus,stage,reviewNote,info,cause:err.message}));
  });
  const started=Date.now();
  let outcome;
  for(let i=0;i<115;i++){
    await new Promise(r=>setTimeout(r,1000));
    outcome=(await room()).jointReviews.find(v=>v.id==='recovery-a-'+r.termId);
    if(outcome)break;
  }
  a.ok(Date.now()-started>88000);
  a.equal(outcome?.evidence.length,1,JSON.stringify(outcome?.openIssues));
  const t=read();
  a.equal(t.lastSessionId,sid);
  a.notEqual(t.lastRun.termId,r.termId);
  const file=work+'/'+t.lastRun.termId;
  await wait(()=>fs.existsSync(file+'.submission'));
  a.ok(fs.readFileSync(file+'.args','utf8').includes('resume '+sid));
  a.equal((await overview()).terms.filter(t=>t.exited===null).length,1);
  console.log('PASS observed abnormal exit, cooldown, original CLI session, one recovery');
};
