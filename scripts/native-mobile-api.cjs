'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
module.exports=async({host,cwd,get,key,req})=>{
  const headers={'x-token':key};
  const url='/api/upload?name='+encodeURIComponent('../메모:1.txt');
  const file=Buffer.from('파일 보존');
  const relay=role=>get(url,{},'POST',role,file.toString('base64'));
  a.equal((await relay('readonly')).status,403);
  const [r,...more]=await Promise.all([relay('full'),...[1,2].map(i=>host.api(url.slice(5),{method:'POST',body:file,headers}))]);
  a.equal(r.status,200);
  const paths=[JSON.parse(r.body).path,...await Promise.all(more.map(async res=>(await res.json()).path))];
  a.equal(new Set(paths).size,3);
  for(const p of paths){
    a.match(path.relative(cwd,p).replaceAll('\\','/'),/^uploads\/\d{8}\/\d{6}_\.\._메모_1(_\d+)?\.txt$/);
    a(fs.readFileSync(p).equals(file));
  }
  const update='/api/system/update',record=cwd+'/data/hub-update.json';
  fs.writeFileSync(record,JSON.stringify({policy:'ask',available:{version:'999.5.0',tag:'v999.5.0',local:cwd},rollback:{cwd},postUpdateNote:{name:'fixture-owner'}}));
  const cache=await req(update);
  a(cache.capabilities.cachedOnly&&cache.pending&&!cache.capabilities.preferences&&!cache.rollback);
  await req(update+'/policy',{policy:'off'},403);
  const policy=await host.api('system/update/policy',{method:'POST',headers:{...headers,'content-type':'application/json'},body:'{"policy":"off"}'});
  a.equal((await policy.json()).pending,false);
  a.equal((await host.api('system/update/dismiss-note',{method:'POST',headers})).status,200);
  const checked=JSON.parse(fs.readFileSync(record,'utf8'));
  a(checked.rollback.cwd===cwd&&!checked.postUpdateNote&&checked.policy==='off');
  console.log('PASS concurrent upload safety, relay permissions and update preferences');
};
