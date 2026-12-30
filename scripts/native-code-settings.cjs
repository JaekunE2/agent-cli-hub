'use strict';
const a=require('node:assert/strict'),p=require('node:path');
module.exports=async({api,host,key,dir,id,root,write})=>{
  await api('search-settings',{},403);
  const read=await host.api('code/search-settings?discover=1');
  a.equal(read.status,200);
  const info=await read.json();
  a.equal(info.executable,'');
  a.equal(typeof info.canDownload,'boolean');
  const set=executable=>host.api('code/search-settings',{method:'POST',headers:{
    'x-token':key,'content-type':'application/json'},body:JSON.stringify({executable})});
  for(const bad of ['es.exe',p.join(dir,'bad.cmd'),p.join(dir,'es.exe'),'\\\\example.invalid\\es.exe']){
    a.equal((await set(bad)).status,400);
  }
  a.equal((await set('')).status,200);
  a.equal((await api('find',{q:'new'})).engine,'workspace');
  a.equal((await api('tree',{id,cwd:''})).root,root);
  write('.gitignore','skip.log\n');
  write('skip.log','ignore test only');
  write('visible.txt','ignore test only');
  const results=await api('search',{q:'ignore test only'});
  a.deepEqual(results.matches.map(v=>v.file),['visible.txt']);
  await api('search',{q:'ignore test only'},403,'readonly');
};
