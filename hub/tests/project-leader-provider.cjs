'use strict';
const fs=require('node:fs'),path=require('node:path');
module.exports=async dir=>{
  const runs=[],cwd=path.join(dir,'work');
  fs.mkdirSync(cwd);
  fs.writeFileSync(cwd+'/README.md','fixture');
  fs.writeFileSync(dir+'/config.json',JSON.stringify({versionStorageDir:path.join(dir,'versions'),remote:'off',consoles:false}));
  fs.copyFileSync(require.resolve('./project-leader-planner.cjs'),dir+'/planner.cjs');
  fs.writeFileSync(dir+'/codex.cmd',['@echo off','if not "%~3"=="read-only" exit /b 2',
    '"'+process.execPath+'" "%~dp0planner.cjs"','exit /b %errorlevel%',''].join('\r\n'));
  fs.writeFileSync(dir+'/plans.jsonl','');
  const inputs=()=>fs.readFileSync(dir+'/plans.jsonl','utf8').split('\n').filter(Boolean).map(s=>JSON.parse(s));
  let pending;
  const hold=()=>{pending=Promise.withResolvers()};
  const resume=()=>{pending?.resolve();pending=null};
  const fake=require('node:http').createServer(async(req,res)=>{
    let raw='';req.setEncoding('utf8');for await(const s of req)raw+=s;
    const body=JSON.parse(raw);
    if(body.stream){
      runs.push(body.messages.at(-1).content);
      res.writeHead(200,{'content-type':'text/event-stream'});
      res.flushHeaders();
      if(pending)await pending.promise;
      const delta={content:'I found the search bottleneck.'};
      return res.end('data: '+JSON.stringify({choices:[{delta}]})+'\n\ndata: [DONE]\n\n');
    }
    const prompt=body.messages[0].content;
    const answer=body.model==='review'?{verdict:process.argv.includes('--recovery')?'UNVERIFIED':'APPROVE',reason:'fixture',
      checks:JSON.parse(prompt.split('\n')[1]).checks.map(({id})=>({id,verdict:'APPROVE',reason:'verified'}))}
      :require('./project-leader-planner.cjs')(dir,prompt);
    res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(answer)}}]}));
  });
  fake.listen(0,'127.0.0.1');
  await require('node:events').once(fake,'listening');
  const url='http://127.0.0.1:'+fake.address().port+'/v1';
  fs.writeFileSync(dir+'/data/local-llm-servers.json',JSON.stringify([
    {id:'test',label:'Fixture LLM',url,protocol:'openai',models:['fixture-model','worker','review']}]));
  const card={agent:'local',model:'worker',serverId:'test',effort:'auto'};
  const reviewSettings={source:'custom',target:{...card,model:'review'},autoFallback:false,fallbacks:[]};
  return {cwd,inputs,runs,hold,resume,execution:{card},reviewSettings,close(){resume();fake.close();fake.closeAllConnections()}};
};
