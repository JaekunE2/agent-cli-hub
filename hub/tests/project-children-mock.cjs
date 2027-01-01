'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http');
const a=require('node:assert/strict');
module.exports=async(dir,test)=>{
  const pending=new Map(),runs=[],reviews=[];
  const fake=http.createServer(async(req,res)=>{
    if(req.url!=='/v1/chat/completions'){res.writeHead(404);return res.end()}
    let raw='';req.setEncoding('utf8');for await(const s of req)raw+=s;
    const {messages,stream}=JSON.parse(raw);
    if(stream===true){
      const id=messages.at(-1).content.match(/fixture-child-([abc])/)[1];
      runs.push(id);
      res.writeHead(200,{'content-type':'text/event-stream'});
      res.flushHeaders();
      pending.set(id,()=>{
        pending.delete(id);
        if(id==='c')return res.end('data: [DONE]\n\n');
        const delta={content:'answer-'+id};
        res.end('data: '+JSON.stringify({choices:[{delta}]})+'\n\ndata: [DONE]\n\n');
      });
      return;
    }
    const input=JSON.parse(messages[0].content.split('\n')[1]);
    reviews.push(input.title);
    const verdict='APPROVE',reason='fixture evidence';
    const checks=input.checks.map(({id})=>({id,verdict,reason}));
    const content=JSON.stringify({verdict,reason,checks});
    const key='review-'+input.title.at(-1);
    await new Promise(resolve=>pending.set(key,()=>{pending.delete(key);resolve()}));
    res.writeHead(200,{'content-type':'application/json'});
    res.end(JSON.stringify({choices:[{message:{content}}]}));
  });
  fake.listen(0,'127.0.0.1');
  await require('node:events').once(fake,'listening');
  try{
    const url='http://127.0.0.1:'+fake.address().port+'/v1';
    const row={id:'fixture',label:'fixture',url,protocol:'openai',models:['demo']};
    fs.writeFileSync(path.join(dir,'data','local-llm-servers.json'),JSON.stringify([row]),{flag:'wx'});
    const result=await test(pending,{agent:'local',serverId:'fixture',model:'demo',effort:'auto'});
    a.deepEqual(runs.sort(),['a','b','c']);
    a.deepEqual(reviews.sort(),['fixture-child-a','fixture-child-b']);
    return result;
  }finally{fake.close();fake.closeAllConnections()}
};
