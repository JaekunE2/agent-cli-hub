'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
module.exports=async({h,dir,key,base,rows})=>{
  const file=dir+'/data/apps.json',old=fs.readFileSync(file);
  const repo='team/saved',id='saved',item={repo,ref:'v2',sha256:'b'.repeat(64)};
  const app={id,name:'보존',storeSource:{key:repo,version:'v1',digest:'sha256:'+'a'.repeat(64)}};
  const data=JSON.stringify({apps:[app,{id:'manual'}],sources:[{url:base+'updates',adapter:'hub'}]});
  const request=async(path='',body,code=200,remote=false)=>{
    const res=await h.api('apps-store/updates'+path,{
      method:body?'POST':'GET',body:JSON.stringify(body),
      headers:{'x-token':key,'content-type':'application/json',...(remote?{'x-real-ip':'192.0.2.1'}:{})}
    });
    a.equal(res.status,code,path);
    return res.json();
  };
  const policy=(b,c)=>request('/policy',{id,...b},c);
  const check=()=>request('/check',{});
  try{
    fs.writeFileSync(file,data);
    rows.updates={apps:[item]};
    await request('/check',{},403,true);
    await request('/policy',{id,policy:'auto'},403,true);
    await policy({policy:'never'},400);
    await policy({id:'manual',policy:'ask'},404);
    a.equal((await request()).pending,0);
    const [one,two]=await Promise.all([check(),request('?check=1')]);
    a.equal(one.apps.length,1);
    a.equal(one.pending,1);
    a.deepEqual(one.apps,two.apps);
    const latest=one.apps[0].available;
    a.equal(latest.version,'v2');
    a.equal(latest.digest,'sha256:'+item.sha256);
    a.equal((await policy({skip:true})).pending,0);
    a.equal((await check()).pending,0);
    item.ref='v3';item.sha256='c'.repeat(64);
    const newer=await check();
    a.equal(newer.pending,1);
    rows.updates={};
    const failure=await check();
    a.ok(failure.error);
    a.deepEqual(failure.apps[0].available,newer.apps[0].available);
    rows.updates={apps:[item]};
    a.equal((await policy({policy:'off'})).apps[0].pending,false);
    await policy({policy:'auto'});
    const auto=(await check()).apps[0];
    a.equal(auto.policy,'auto');
    a.match(auto.autoError.error,/앱 ID와 출처/);
    a.equal(fs.readFileSync(file,'utf8'),data);
    item.sha256='a'.repeat(64);
    a.equal((await check()).apps[0].available,null);
  }finally{
    delete rows.updates;
    fs.writeFileSync(file,old);
  }
};
