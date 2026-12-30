'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {once}=require('node:events');
const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-local-llm-'));
const dir=path.join(root,'hub'),key=require('node:crypto').randomUUID();
const state={calls:[]};
const http=require('./native-local-llm-fake.cjs')(state);
async function run(){
  http.listen(0,'127.0.0.1');await once(http,'listening');
  const base='http://127.0.0.1:'+http.address().port;
  fs.mkdirSync(dir+'/data',{recursive:true});
  fs.writeFileSync(dir+'/.token',key);
  const config={vaultDir:'workspace/vault',llm:{
    url:base.replace('://','://demo:only@')+'/?hidden=1#fixture',
    model:'legacy',agentModel:'legacy',fastModel:'quick'}};
  fs.writeFileSync(dir+'/config.json',JSON.stringify(config));
  const host=await require('./native-server-fixture.cjs')(dir,key,null,null,true);
  try{
    async function call(route,body,status=200,extra={}){
      const r=await host.api(route,{method:body?'POST':'GET',
        headers:{'x-token':key,'content-type':'application/json',...extra},body:body?JSON.stringify(body):undefined});
      a.equal(r.status,status,route+' '+(body?.action||'GET'));return r.json();
    }
    const llm=(body,status,extra)=>call('local-llm/servers',body,status,extra);
    const get=(query,status)=>call('local-llm/servers?'+new URLSearchParams(query),null,status);
    const snips=(body,status)=>call('slash-snippets',body,status);
    const initial=await llm();
    a.equal((await call('overview')).features.localLlm,true);
    const route='local-llm/tools',folder=dir+'/llm-tools/sample';
    await call(route,null,403,{'x-real-ip':'192.0.2.1'});
    a.deepEqual((await call(route)).tools,[]);
    fs.mkdirSync(folder,{recursive:true});
    const meta={name:'sample',language:'python',file:'main.py',description:'fixture',parameters:{}};
    const code='# inert sample';
    const spec=JSON.stringify([meta.description,meta.parameters,meta.language,null]);
    meta.approvedBy='user';
    meta.approvedHash=require('node:crypto').createHash('sha256').update(spec).update(code).digest('hex').slice(0,16);
    fs.writeFileSync(folder+'/tool.json',JSON.stringify(meta));
    fs.writeFileSync(folder+'/main.py',code);
    a.deepEqual(await call(route),{tools:[{name:'sample',language:'python',approved:true}],truncated:false});
    fs.appendFileSync(folder+'/main.py',' updated');
    a.equal((await call(route)).tools[0].approved,false);
    a.equal(initial.compatibility,true);
    a.deepEqual(initial.servers,[{id:'default',label:'기존 서버',url:base,models:['legacy','quick']}]);
    await require('./native-local-llm-servers.cjs')({llm,get,base,dir,state});
    await require('./native-local-llm-snippets.cjs')({dir,snips,config});
    console.log('PASS Local LLM settings, discovery, simulated compatibility probes and vault snippets');
  }finally{await host.stop(true)}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{
  http.close();
  if(path.dirname(root)===path.resolve(require('node:os').tmpdir())&&
    path.basename(root).startsWith('hub-local-llm-'))fs.rmSync(root,{recursive:true,force:true});
});
