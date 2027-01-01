'use strict';
const a=require('node:assert/strict'),fs=require('node:fs');
const {gitDir,seed}=require('./structured-candidates-fixture.cjs');
const draft='Claude와 Codex가 각각 구현해줘 button for mobile';
const calls=[];
const fake=require('node:http').createServer(async(req,res)=>{
  if(req.url!=='/v1/chat/completions'||req.method!=='POST'){res.writeHead(404);return res.end()}
  let raw='';req.setEncoding('utf8');for await(const chunk of req)raw+=chunk;
  const message=JSON.parse(raw).messages[0].content;
  const {direction,task}=JSON.parse(message.split('\n')[1]);
  calls.push({direction,task});
  const text=direction==='second'?'codex':'other';
  const tasks=[{path:'index.html',content:'<!doctype html><p>'+text+'</p>'}];
  res.writeHead(200,{'content-type':'application/json'});
  res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({tasks})}}]}));
});
require('./phase-fixture.cjs')(async dir=>{
  fake.listen(0,'127.0.0.1');
  await require('node:events').once(fake,'listening');
  const url='http://127.0.0.1:'+fake.address().port+'/v1';
  fs.writeFileSync(dir+'/data/local-llm-servers.json',JSON.stringify([
    {id:'fixture',label:'fixture',url,protocol:'openai',models:['demo']}]));
  return seed(dir);
},async({open,data,server,post})=>{
  for(const width of [1280,390]){
    const touch=width===390,writes=[];
    calls.length=0;
    const page=await open(width,null,touch);
    const en=await page.locator('html').getAttribute('lang')==='en';
    await page.route(url=>url.pathname==='/api/projects/candidates',route=>{
      const req=route.request();
      if(req.method()==='POST'){
        const body=req.postDataJSON(),model=JSON.stringify(['local','fixture','demo']);
        if(body.action!=='start'||body.candidates?.length!==2||body.candidates.some(v=>v!==model))return route.abort();
      }
      return route.fallback();
    });
    page.on('request',r=>{
      if(r.method()==='POST'&&new URL(r.url()).pathname==='/api/structured-chat')writes.push(r.postDataJSON());
    });
    const hit=el=>touch?el.tap():el.click();
    const ctx={page,draft,writes,hit,server,post,en,...data[width]};
    await require('./structured-candidates-form.cjs')(ctx);
    await require('./structured-candidates-results.cjs')(ctx);
    a.deepEqual(calls.map(c=>c.direction).sort(),['first','second']);
    a.ok(calls.every(c=>c.task===draft));
    await require('./structured-candidates-isolate.cjs')(ctx);
    console.log('PASS structured candidates '+width+'px suggestion, failed screen, one apply, cleared draft, busy rejection, isolated branch');
    await page.close();
  }
},{gitDir}).catch(e=>{console.error(e.stack?.split('?')[0]);process.exitCode=1}).finally(()=>fake.close());
