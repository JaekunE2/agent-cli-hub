'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const crypto=require('node:crypto');
const sid=crypto.randomUUID(),source=Buffer.from('[1]');
const hash=crypto.createHash('sha256').update(source).digest('hex');
function seed(dir){
  const folder=path.join(dir,'backup'),cwd=path.join(dir,'work');
  const home=path.join(dir,'.codex/sessions/2026/12/01');
  fs.mkdirSync(home,{recursive:true});
  fs.mkdirSync(folder);
  fs.mkdirSync(cwd);
  const file=path.join(cwd,'report-변환-'+hash.slice(0,16)+'.json');
  const msg=(role,text)=>({type:'response_item',timestamp:new Date().toISOString(),
    payload:{type:'message',role,content:[{type:role==='user'?'input_text':'output_text',text}]}});
  const log=path.join(home,'rollout-test-'+sid+'.jsonl');
  const rows=[{type:'session_meta',payload:{id:sid,source:'cli',cwd}},msg('user','이전 보고서'),
    msg('assistant','[결과]('+require('node:url').pathToFileURL(file).href+')')];
  fs.writeFileSync(log,rows.map(v=>JSON.stringify(v)).join('\n')+'\n');
  return {file,folder,sid,log};
}

async function register({data:{file,folder},server,post}){
  const convert=()=>post('artifacts/converted?session='+sid+'&name=report&ext=json',source,
    {'x-hub-convert':'1','content-type':'application/octet-stream'});
  const conversion=await convert();
  a.equal(conversion.status,200);
  const saved=await conversion.json();
  a.equal(saved.path,file);
  const r=await server.api('artifact-file?session='+sid+'&path='+encodeURIComponent(file));
  const version=r.headers.get('etag');
  a.equal(await r.text(),'[1]');
  const doc=await(await server.api('transcript?id='+sid)).json();
  const input={sid,path:file,at:1,stamp:doc.messages[1].ts,kind:'data',version,
    evidence:{actual:1},criteria:{expected:1}};
  const verification=await post('transcript/verification',input);
  a.equal(verification.status,200);
  const {run}=await verification.json();
  a.equal(run.contentSha256,hash);
  a.equal((await post('session/backup',{action:'save',folder,onDelete:false})).status,200);
  return {convert,run,pinId:saved.pinId,input};
}
module.exports={seed,register};
