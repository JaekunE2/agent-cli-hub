'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const file=(dir,key)=>path.join(dir,'data/direct-calls',require('node:crypto').createHash('sha256').update(key).digest('hex')+'.json');
module.exports=async({p,server,dir,id,width})=>{
  const query=n=>'transcript?directMode=delta&termId=987&id='+id(n);
  const read=async(n,status=200,more='')=>{
    const r=await server.api(query(n)+more);
    a.equal(r.status,status);
    return r.json();
  };
  const normal=await read(10);
  a.deepEqual(normal.directCalls.map(v=>v.reply),['scope-10']);
  const same=await read(10,200,'&ifTag='+normal.etag+'&directRev='+normal.directRev);
  a.ok(same.unchanged&&same.directRev===normal.directRev&&!same.directCalls);
  for(const n of [11,12,13,14,15]){
    const page=await read(n,n===11||n===15?404:200);
    a.equal(page.directCalls,undefined);
    a.equal(page.directRev,undefined);
    if(![11,15].includes(n))a.ok(page.messages.length);
  }
  a.equal(fs.existsSync(file(dir,id(14))),false);
  a.equal(fs.readFileSync(file(dir,id(13)),'utf8'),'{broken');
  for(const name of ['x-hub-relay-role','x-real-ip','cf-connecting-ip']){
    const keys=await p.evaluate(async({name,url})=>{
      const page=await api('/api/'+url,{headers:{[name]:name==='x-hub-relay-role'?'owner':'192.0.2.1'}});
      return Object.keys(page);
    },{name,url:query(10)});
    a.ok(keys.includes('messages')&&!keys.some(key=>key.startsWith('direct')),name);
  }
};
module.exports.seed=(dir,id,codex)=>{
  const original=fs.readFileSync(codex(1));
  fs.mkdirSync(path.dirname(file(dir,id(10))),{recursive:true});
  for(const n of [10,11,12,13,14,15,987]){
    if(n<=14)fs.writeFileSync(codex(n),original);
    if(n!==14)fs.writeFileSync(file(dir,n===987?'term:987':id(n)),n===13?'{broken':
      JSON.stringify([{id:'dc-'+n,reply:'scope-'+n,agent:'codex',ts:1,status:'done'}]));
  }
  fs.writeFileSync(path.join(dir,'data/projects.json'),JSON.stringify({projects:[],hidden:[id(11)]}));
  fs.writeFileSync(path.join(dir,'data/session-archive.json'),JSON.stringify([id(12)]));
};
