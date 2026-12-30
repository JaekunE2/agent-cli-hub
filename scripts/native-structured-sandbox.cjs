'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
// No VM lifecycle commands here. Valid create/start/connect/list use the Rust mock.
module.exports=async({api,dir})=>{
  const profileId=require('node:crypto').randomUUID(),folder=path.join(dir,'work');
  const data=path.join(dir,'data','local-sandbox-profiles.json');
  const fixture=JSON.stringify([{id:profileId,name:'fixture',memoryMb:2048,folder}]);
  fs.writeFileSync(data,fixture,{flag:'wx'});
  const remote={'x-real-ip':'192.0.2.1'};
  const get=b=>({action:'download',profileId,...b});
  for(const url of ['sandbox','local-llm/sandbox']){
    await api(get(),401,{}, {'x-token':'untrusted'},url);
    await api(get(),403,{},remote,url);
    await api(null,404,{id:'unknown'},{},url);
    await api({action:'create',name:'x',memoryMb:2047},400,{},{},url);
    await api(get({action:'delete'}),400,{},{},url);
    await api(get({action:'stop'}),400,{},{},url);
    await api(get({action:'exec'}),400,{},{},url);
    const response=await api(get(),200,{},{},url);
    a.match(response.xml,/<ReadOnly>true<\/ReadOnly>/);
    a.match(response.xml,/<Networking>Disable<\/Networking>/);
    a.match(response.xml,/<ClipboardRedirection>Disable<\/ClipboardRedirection>/);
    a.match(response.xml,/<vGPU>Disable<\/vGPU>/);
    a.match(response.xml,/<ProtectedClient>Enable<\/ProtectedClient>/);
  }
  await api({action:'open'},403,{},remote,'sandbox/desktop');
  await api({action:'frame',token:'invalid'},409,{},{} ,'sandbox/desktop');
  a.deepEqual(await api({action:'close',token:'invalid'},200,{},{} ,'sandbox/desktop'),{});
  a.equal(fs.readFileSync(data,'utf8'),fixture);
};
