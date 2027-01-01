'use strict';
const fs=require('node:fs'),path=require('node:path'),{once}=require('node:events');
module.exports=async test=>{
  let stream;
  const packet=delta=>'data: '+JSON.stringify({choices:[{delta}]})+'\n\n';
  const provider=require('node:http').createServer(async(req,res)=>{
    let raw='';
    for await(const chunk of req)raw+=chunk;
    const last=JSON.parse(raw).messages.at(-1);
    res.writeHead(200,{'content-type':'text/event-stream'});
    if(last.role!=='tool'){
      const fn={name:'read_file',arguments:'{"path":"note.md"}'};
      return res.end(packet({tool_calls:[{index:0,id:'check',type:'function',function:fn}]})+'data: [DONE]\n\n');
    }
    stream=res;
    res.write(packet({content:'a'}));
  });
  provider.listen(0,'127.0.0.1');
  await once(provider,'listening');
  function seed(dir){
    const cwd=path.join(dir,'work');
    fs.mkdirSync(cwd);
    fs.writeFileSync(path.join(cwd,'note.md'),'fixture');
    const url='http://127.0.0.1:'+provider.address().port+'/v1';
    fs.writeFileSync(dir+'/data/local-llm-servers.json',JSON.stringify([{
      id:'fixture',label:'test',url,protocol:'openai',models:['gpt-oss']
    }]));
    return cwd;
  }
  try{
    await require('./phase-fixture.cjs')(seed,async ctx=>{
      const append=content=>stream.write(packet({content}));
      const finish=()=>stream.end('data: [DONE]\n\n');
      try{await test({...ctx,append,finish})}finally{if(stream&&!stream.writableEnded)finish()}
    });
  }finally{provider.close()}
};
