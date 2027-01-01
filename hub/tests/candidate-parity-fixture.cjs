'use strict';
const fs=require('node:fs');
const {seed}=require('./structured-candidates-fixture.cjs');
const html=(label,button='run')=>`<!doctype html><html><head><title>${label}</title></head>
<body style="margin:0"><input id="query" style="box-sizing:border-box;display:block;width:100%;height:40vh">
<button id="${button}" style="width:100%;height:50vh"
onclick="this.textContent=document.getElementById('query').value.length===16?'42':'ready'">${label}</button></body></html>`;
module.exports=(mode,calls)=>{
  const fake=require('node:http').createServer(async(req,res)=>{
    if(req.url!=='/v1/chat/completions'||req.method!=='POST')return res.writeHead(404).end();
    let raw='';req.setEncoding('utf8');for await(const chunk of req)raw+=chunk;
    const input=JSON.parse(JSON.parse(raw).messages[0].content.split('\n')[1]);
    calls.push(input);
    const {direction,baseChanges,referenceChanges}=input;
    const bad=mode==='record'&&direction==='second'&&!baseChanges;
    const label=referenceChanges?'second + first':direction;
    const tasks=[{path:'index.html',content:html(label,bad?'wrong':'run')}];
    if(!baseChanges)tasks.push({path:'design.css',content:'/* '+direction+' */'});
    res.writeHead(200,{'content-type':'application/json'});
    res.end(JSON.stringify({choices:[{message:{content:JSON.stringify({tasks})}}]}));
  });
  return {close:()=>fake.close(),async seed(dir){
    fake.listen(0,'127.0.0.1');
    await require('node:events').once(fake,'listening');
    const url='http://127.0.0.1:'+fake.address().port+'/v1';
    fs.writeFileSync(dir+'/data/local-llm-servers.json',JSON.stringify([
      {id:'fixture',label:'fixture',url,protocol:'openai',models:['demo']}]));
    const data=await seed(dir);
    for(const d of Object.values(data)){
      d.git('config','--local','core.autocrlf','false');
      fs.writeFileSync(d.chat.cwd+'/index.html',html('original'));
      fs.writeFileSync(d.chat.cwd+'/design.css','/* original */');
      d.git('add','web/index.html','web/design.css');
      d.git('commit','-qm','form');
      d.head=d.git('rev-parse','HEAD');
    }
    return data;
  }};
};
