'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({api,create,host,key,state})=>{
  const dir=fs.mkdtempSync(path.join(create.cwd,'rpc-'));
  const {id}=await api({...create,cwd:dir},201);
  const {settingsRevision}=await api({...create,id,cwd:dir,action:'configure',revision:0});
  const endpoint='structured-chat/code-mode',stamp=state.calls.length;
  const request=(calls,status=200,headers={},extra={})=>
    api({id,settingsRevision,calls,...extra},status,{},headers,endpoint);
  const file='info.txt';
  fs.writeFileSync(path.join(dir,file),'demo-example password=fixture-private-value\n'+'x'.repeat(1900));
  fs.writeFileSync(path.join(dir,'.env'),'hidden example');
  const call=(tool,args={})=>({tool,args});
  const read=name=>call('batch_read',{paths:[name]});
  const calls=[call('project_info'),call('workspace_snapshot'),call('code_search',{query:'demo-example'}),read(file)];
  const {results}=await request(calls);
  a.equal(results[0].readOnly,true);
  a.match(JSON.stringify(results[1]),/info\.txt/);
  a.equal(results[2].matches[0].file,file);
  a.match(results[3].files[0].text,/demo-example/);
  a.doesNotMatch(JSON.stringify(results),/fixture-private-value|\.env/);
  for(const tool of ['safe_patch','scoped_exec','exec','device'])await request([call(tool)],403);
  for(const header of [{'x-real-ip':'192.0.2.1'},{'x-hub-relay-role':'owner'},{origin:'http://127.0.0.1:'+host.port}]){
    await request(calls,403,header);
  }
  for(const name of ['.env','../info.txt',path.join(dir,file)])await request([read(name)],400);
  await request(calls,409,{},{settingsRevision:settingsRevision+1});
  await request(calls,400,{},{cwd:create.cwd});
  await request(Array(33).fill(calls[0]),413);
  await request(Array(16).fill(read(file)),413);
  const raw=(auth,body)=>host.api(endpoint,{method:'POST',headers:{'x-token':auth,'content-type':'application/json'},body});
  a.equal((await raw(key,' '.repeat(96*1024+1))).status,413);
  a.ok([401,403].includes((await raw('bad','{}')).status));
  a.equal(state.calls.length,stamp,'no model calls or messages');
};
