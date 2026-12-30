'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({git,dir,cwd,p,t,save,post,remote,write,head,ref})=>{
  const calls=[];
  let invalid=false;
  const fake=require('node:http').createServer(async(req,res)=>{
    let raw='';for await(const chunk of req)raw+=chunk;
    calls.push(JSON.parse(raw));
    const row={id:1,text:'both sides'};
    if(invalid)row.path='../outside';
    const content=JSON.stringify({resolutions:[row]});
    res.writeHead(200,{'content-type':'application/json'});
    res.end(JSON.stringify({choices:[{message:{content}}]}));
  });
  fake.listen(0,'127.0.0.1');
  await require('node:events').once(fake,'listening');
  try{
    const url='http://127.0.0.1:'+fake.address().port+'/v1';
    fs.writeFileSync(cwd+'/data/local-llm-servers.json',JSON.stringify([
      {id:'fixture',label:'test',url,protocol:'openai',models:['demo']}]));
    p.execution={merge:{agent:'local',serverId:'fixture',model:'demo',effort:'auto'}};
    t.writePaths=['unrelated'];save();
    a.equal((await post()).resolveMerge,undefined);
    t.writePaths=['other'];save();
    const plan=async()=>{
      const row=await post();
      a.equal(row.preview.conflicts,1);
      a.equal(row.resolver?.model,'demo',JSON.stringify(row.preview));
      a.ok(row.resolveMerge);a.equal(row.confirmMerge,undefined);
      return {resolveMerge:row.resolveMerge};
    };
    const ask=await plan();
    a.equal((await remote(ask)).status,403);
    await post({confirmMerge:ask.resolveMerge},409);
    a.equal(calls.length,0);
    invalid=true;
    await post(await plan(),409);
    invalid=false;
    const before=git('count-objects','-v');
    const r=await post(await plan());
    a.equal(git('count-objects','-v'),before);
    a.ok(r.confirmMerge);a.equal(r.preview.ready,true);
    a.equal(r.preview.sections[0].replacement,'both sides');
    a.ok(calls.every(c=>!c.tools?.length&&c.model==='demo'));
    a.ok(calls[0].messages[0].content.includes('metadata'));
    await require('./native-project-merge-confirm.cjs')({r,plan,dir,head,git,ref,write,post,t,calls});
  }finally{fake.close();fake.closeAllConnections()}
};
