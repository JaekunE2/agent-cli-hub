'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createHash,randomUUID}=require('node:crypto');
module.exports=async({dir,key,send,h,file,wait})=>{
  a.ok(dir.includes('native-launch-'));
  const text='파일 복원 '+key+' · '+'검증'.repeat(200);
  await send(200,text);
  const get=()=>fs.readFileSync(file+'.inputs','utf8').trim().split('\n').map(s=>JSON.parse(s));
  await wait(()=>get().some(s=>s.startsWith('Read the entire UTF-8 file at "')));
  const wire=get().find(s=>s.startsWith('Read the entire UTF-8 file at "')).split(' [Hub SMART')[0];
  const actual=wire.split('"')[1];
  const bytes=fs.readFileSync(actual);
  a.ok(!bytes.includes(key));
  a.ok(bytes.includes('검증'.repeat(200)));
  const digest=data=>createHash('sha256').update(data).digest('hex');
  a.equal(actual,path.join(dir,'data','project-prompts',digest(bytes)+'.md'));
  const outside=path.join(dir,digest(bytes)+'.md');
  fs.writeFileSync(outside,bytes);
  const corrupt=path.join(path.dirname(actual),'a'.repeat(64)+'.md');
  fs.writeFileSync(corrupt,'이 내용은 복원 금지');
  const now=new Date().toISOString(),sid=randomUUID();
  const subdir=path.join(dir,'.codex','sessions',...now.slice(0,10).split('-'));
  const lines=[{type:'session_meta',payload:{id:sid,cwd:dir}},
    ...[actual,outside,corrupt].map(loc=>({type:'response_item',timestamp:now,payload:{
      type:'message',role:'user',content:[{type:'input_text',text:wire.replace(actual,loc)}]}}))];
  fs.mkdirSync(subdir,{recursive:true});
  fs.writeFileSync(path.join(subdir,'rollout-'+sid+'.jsonl'),lines.map(v=>JSON.stringify(v)).join('\n')+'\n');
  const read=async()=>await (await h.api('transcript?id='+sid)).json();
  await wait(async()=>Array.isArray((await read()).messages));
  const data=await read();
  a.equal(data.messages[0].text,bytes.toString());
  a.ok(!JSON.stringify(data).includes('이 내용은 복원 금지'));
  a.equal(data.messages.filter(m=>m.text===bytes.toString()).length,1);
  console.log('PASS chat prompt wrapper, token mask, content hash and trusted path');
};
