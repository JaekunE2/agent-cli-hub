'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),{randomUUID}=require('node:crypto');
const sid=randomUUID(),turn_id=randomUUID();
let file;
function line(type,payload){fs.appendFileSync(file,JSON.stringify({type,payload,timestamp:new Date().toISOString()})+'\n')}
async function cases({work,h,key}){
  const id='72',meta={agent:'codex',sessionId:sid,status:'idle',cwd:work};
  const headers={'x-token':key,'content-type':'application/json'};
  const res=await fetch('http://127.0.0.1:'+h.id.ptyPort+'/spawn',{headers,method:'POST',
    body:JSON.stringify({id,cmd:process.execPath,cwd:work,args:['-e',"console.log('> ');setTimeout(()=>{},6500)"],
      env:{SystemRoot:process.env.SystemRoot},meta})});
  const term=await res.json();
  a.equal(res.status,200);
  await new Promise(r=>setTimeout(r,450));
  const sent=await h.api('term/send',{method:'POST',headers,body:JSON.stringify({id,expectedSessionId:sid,
    expectedStartedAt:term.startedAt,text:'fixture',submit:true})});
  const ack=await sent.json();
  a.equal(sent.status,200,ack.code||ack.error);
  line('event_msg',{type:'task_started',turn_id});
  line('response_item',{type:'message',role:'user',content:[{type:'input_text',text:ack.submittedText||'fixture'}]});
  fs.writeFileSync(work+'/sub dir/note.md','replacement\nnext\n');
  fs.writeFileSync(work+'/new.txt','added\n');
  line('response_item',{type:'message',role:'assistant',phase:'final_answer',content:[{type:'output_text',text:'result'}]});
  line('event_msg',{type:'task_complete',turn_id});
  const read=async()=> (await(await h.api('transcript?id='+sid)).json()).messages.at(-1).workResult;
  const info=await read();
  a.ok(info?.gitSnapshot);
  a.deepEqual(info.files.map(f=>[f.path,f.added,f.removed]),[['new.txt',1,0],['sub dir/note.md',2,1]]);
  a.deepEqual(await read(),info);
  console.log('PASS direct write, dirty baseline, added file, stable transcript');
}
cases.seed=({dir,work})=>{
  fs.mkdirSync(dir+'/.codex/sessions',{recursive:true});
  file=dir+'/.codex/sessions/rollout-'+sid+'.jsonl';
  line('session_meta',{id:sid,cwd:work,source:'cli'});
};
require('./check-native-session-isolation.cjs')(cases);
