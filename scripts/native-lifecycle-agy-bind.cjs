'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite'),{randomUUID}=require('node:crypto');
const {pathToFileURL}=require('node:url'),delay=require('node:timers/promises').setTimeout;
module.exports=async({dir,work,post,terms,wait,root,file})=>{
  const t=await post('new',{kind:'agy',cwd:work,launchId:randomUUID()});
  const target=async()=> (await terms()).find(row=>row.id===t.id);
  await wait(async()=> (await target())?.lastOutputAt>0);
  const pid=(await target()).pid;
  const text='새 AGY 대화';
  await post('send',{id:t.id,expectedStartedAt:t.startedAt,text,submit:true});
  const log=fs.openSync(root(dir)+'/cli.log','a');
  const db=new DatabaseSync(file(dir));
  const create=(time,folder=work,body=text)=>{
    const id=randomUUID();
    const path=root(dir)+'/brain/'+id+'/.system_generated/logs';
    fs.mkdirSync(path,{recursive:true});
    fs.writeFileSync(path+'/transcript_full.jsonl',JSON.stringify({type:'USER_INPUT',
      created_at:new Date(time).toISOString(),content:'<USER_REQUEST>'+body+'</USER_REQUEST>'})+'\n');
    fs.writeFileSync(root(dir)+'/conversations/'+id+'.pb','cli');
    db.prepare('INSERT INTO conversation_summaries(conversation_id,title,workspace_uris) VALUES(?,?,?)')
      .run(id,'first',JSON.stringify([pathToFileURL(folder).href]));
    return id;
  };
  const record=(id,worker=pid)=>fs.writeSync(log,
    'I1229 09:34:10.510  '+worker+' tui.go:123] Created conversation '+id+'\n');
  try{
    const stamp=Date.now();
    record(create(t.startedAt-10000));
    const id=create(stamp);
    record(id,pid+1);
    await delay(390);
    a.equal((await target()).meta.sessionId,undefined);
    record(create(stamp,dir));
    await delay(680);
    a.equal((await target()).meta.sessionId,undefined);
    record(id);
    record(create(stamp,work,'wrong text'),pid+1);
    await wait(async()=>!!(await target())?.meta.sessionId);
    a.equal((await target()).meta.sessionId,id);
    a.equal((await terms()).filter(r=>r.meta.sessionId===id).length,1);
    console.log('PASS AGY matching PID, first input, generation, workspace and single session binding');
  }finally{db.close();fs.closeSync(log)}
};
