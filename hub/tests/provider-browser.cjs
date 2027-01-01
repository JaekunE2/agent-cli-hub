'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const phase=require('./phase-fixture.cjs'),state={calls:[],efforts:['low','high']};
const fake=require('../../scripts/native-structured-fake.cjs')(state);
const review=require('../../scripts/native-project-review-fake.cjs')(state);
async function seed(dir){
  const cwd=path.join(dir,'work');
  fs.mkdirSync(cwd);
  fs.writeFileSync(path.join(cwd,'note.md'),'demo');
  fs.writeFileSync(path.join(cwd,'readback-fixture.txt'),'한글🙂'+'\t'.repeat(11996)+'끝');
  if(process.platform==='win32'){
    fs.writeFileSync(path.join(dir,'codex.cmd'),'@echo off\r\necho attempt>>"%~dp0attempts.txt"\r\necho 401 unauthorized 1>&2\r\nexit /b 1\r\n');
  }
  const servers=[];
  for(const [id,server] of [['fixture',fake],['review',review]]){
    server.listen(0,'127.0.0.1');await require('node:events').once(server,'listening');
    servers.push({id,label:id,url:'http://127.0.0.1:'+server.address().port,models:['gpt-oss','demo','busy','rejected','missing']});
  }
  fs.writeFileSync(dir+'/data/local-llm-servers.json',JSON.stringify(servers));
  fs.writeFileSync(dir+'/data/local-llm-perf.json',JSON.stringify({fixture:{maxContextTokens:4096},review:{maxContextTokens:8192}}));
  return {cwd,dir};
}
phase(seed,async({dir,open,server,post,data})=>{
  const send=async(route,b,expected=200)=>{
    const response=await post(route,b),result=await response.json();
    a.equal(response.status,expected,route+' '+(b.action||'')+' '+(result.error||''));
    return result;
  };
  const id=await require('./provider/chat.cjs')({server,send,state,...data});
  await require('../../scripts/native-lifecycle-codex-tokens.cjs')({dir,h:server});
  const project=await require('./provider/review.cjs')({server,send,state,...data});
  for(const width of [1280,390])await require('./provider/render.cjs')(await open(width),width,id,project);
}).catch(e=>{console.error(e.stack?.split('?')[0]);process.exitCode=1}).finally(()=>{
  for(const server of [fake,review])server.close();
});
