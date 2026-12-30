'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-structured-'));
const key=require('node:crypto').randomUUID(),state={calls:[],release:null};
const fake=require('./native-structured-fake.cjs')(state);
async function run(){
  fake.listen(0,'127.0.0.1');await require('node:events').once(fake,'listening');
  const url='http://127.0.0.1:'+fake.address().port+'/v1';
  const cwd=path.join(dir,'work');
  fs.mkdirSync(cwd);fs.mkdirSync(dir+'/data');
  fs.writeFileSync(dir+'/.token',key);
  fs.writeFileSync(dir+'/config.json',JSON.stringify({vaultDir:path.join(dir,'vault')}));
  fs.writeFileSync(cwd+'/note.md','first\nsecond\nthird\n');
  fs.writeFileSync(dir+'/data/local-llm-servers.json',JSON.stringify([{id:'fixture',label:'test',
    url,protocol:'openai',models:['gpt-oss','demo','qwen4:demo']}]));
  const cli=require('./native-structured-cli.cjs');
  const host=await cli.start(dir,key);
  try{
    async function api(body,status=200,q={},extra={},route='structured-chat'){
      const r=await host.api(route+'?'+new URLSearchParams(q),{
        method:body?'POST':'GET',headers:{'x-token':key,'content-type':'application/json',...extra},
        body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(5500)});
      const v=await r.json();
      a.equal(r.status,status,(body?.action||'GET')+' '+(v.error||''));return v;
    }
    const get=(id,query)=>api(null,200,{id,...query});
    const create={action:'create',agent:'local',account:'gpt-oss',serverId:'fixture',group:'demo',cwd};
    async function wait(id,predicate){
      const end=Date.now()+5000;
      do{
        const v=await get(id);if(predicate(v))return v;
        await new Promise(resolve=>setTimeout(resolve,25));
      }while(Date.now()<end);
      a.fail('Timed out waiting for isolated chat');
    }
    const shared={dir,api,get,wait,state,create,host,key};
    await require('./native-structured-suites.cjs')(shared,cli);
  }finally{await cli.stop(host,dir)}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{
  fake.close();
  if(path.dirname(dir)===path.resolve(require('node:os').tmpdir())&&
     path.basename(dir).startsWith('hub-structured-'))fs.rmSync(dir,{recursive:true,force:true});
});
