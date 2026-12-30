'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const delay=require('node:timers/promises').setTimeout;
module.exports=async({s,dir,work,sub,current,request,key,base})=>{
  const source=path.join(dir,'.claude/projects/temp',s.sessionId+'.jsonl');
  const write=(type,content,stop_reason)=>fs.appendFileSync(source,JSON.stringify({type,cwd:work,
    sessionId:s.sessionId,timestamp:new Date().toISOString(),message:{role:type,content,stop_reason}})+'\n');
  const read=p=>fs.existsSync(path.join(p,'sent'))?fs.readFileSync(path.join(p,'sent'),'utf8'):'';
  write('user','turn 1');write('assistant','partial','tool_use');
  await delay(475);
  a.equal((await current()).state,'waiting');
  a.equal(read(sub),'');
  write('assistant','final answer '+key,'end_turn');
  // A second explicit user operation wakes the worker. Only the first chain uses this prior answer.
  const {chain:next}=await request({...base,targetMode:'new',targetAgent:'claude',targetCwd:dir});
  for(let i=0;i<145&&!read(sub).includes('NEXT');i++)await delay(55);
  const row=await current();
  a.equal(row.state,'triggered',row.lastError);
  await delay(180);
  a.equal(read(sub).split('NEXT').length,2);
  a.ok(read(sub).includes('final answer'));
  a.ok(!read(sub).includes(key)&&!read(sub).includes('partial'));
  a.equal(read(work),'');
  await request(null,200,'?id='+next.id+'&mode=cancel');
};
