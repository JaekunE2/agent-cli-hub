'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const delay=require('node:timers/promises').setTimeout;
module.exports=async({s,h,dir,work,sub,current,request,key,base})=>{
  const source=path.join(dir,'.claude/projects/temp',s.sessionId+'.jsonl');
  const write=(type,content,stop_reason,cwd=work,sessionId=s.sessionId,file=source)=>
    fs.appendFileSync(file,JSON.stringify({type,cwd,sessionId,timestamp:new Date().toISOString(),message:{role:type,content,stop_reason}})+'\n');
  const read=p=>fs.existsSync(path.join(p,'sent'))?fs.readFileSync(path.join(p,'sent'),'utf8'):'';
  // Warm an empty catalog before the first transcript appears.
  const listed=async()=> (await(await h.api('recent?includeInternal=1')).json()).sessions.some(t=>t.sessionId===s.sessionId);
  a.equal(await listed(),false);
  const reject=async()=>{
    const {chain:x}=await request(base);
    await request(null,200,'?id='+x.id+'&mode=remove');
    await delay(270);
    a.equal((await current()).state,'waiting');
    a.equal(read(sub),'');
  };
  write('user','turn 1');write('assistant','partial','tool_use');
  await delay(475);
  a.equal((await current()).state,'waiting');
  a.equal(read(sub),'');
  write('assistant','other folder','end_turn',sub);
  await reject();
  write('assistant','other session','end_turn',work,require('node:crypto').randomUUID());
  await reject();
  const other=path.join(dir,'.claude/projects/other',s.sessionId+'.jsonl');
  fs.mkdirSync(path.dirname(other));
  write('assistant','duplicate folder','end_turn',sub,s.sessionId,other);
  write('assistant','duplicate id','end_turn');
  await reject();
  write('assistant','final answer '+key,'end_turn');
  fs.unlinkSync(other);
  // A second explicit user operation wakes the worker. Only the first chain uses this prior answer.
  const {chain:next}=await request({...base,targetMode:'new',targetAgent:'claude',targetCwd:dir});
  for(let i=0;i<145&&!read(sub).includes('NEXT');i++)await delay(55);
  const row=await current();
  a.equal(row.state,'triggered',row.lastError);
  await delay(180);
  a.equal(read(sub).split('NEXT').length,2);
  a.ok(read(sub).includes('final answer'));
  a.ok(!read(sub).includes(key)&&!/partial|other folder|other session|duplicate/.test(read(sub)));
  a.equal(read(work),'');
  await request(null,200,'?id='+next.id+'&mode=cancel');
};
