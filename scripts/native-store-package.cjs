'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
module.exports=async({h,dir,key,call})=>{
  const folder=path.join(dir,'패키지');
  fs.mkdirSync(folder);
  const put=(name,s)=>fs.writeFileSync(path.join(folder,name),s);
  const manifest={id:'review',name:'테스트',version:'1',description:'Preview',requires:{ccd:'>=1'},
    env:{BAD:'ignore'},settings:[{key:'PORT',type:'number',required:true},{key:'KEY',type:'secret'}],
    schedule:{enabled:true},session:{autoMatchCwd:true}};
  const write=()=>put('app.json',JSON.stringify(manifest));
  write();
  put('README.md','store preview');
  put('CHANGELOG.md','## New\nFirst version');
  put('.env.local','excluded');
  await call({source:folder});
  const entry=(await call()).entries.find(e=>e.repo===folder);
  const post=async(body={},code=200)=>{
    const r=await h.api('apps-store/package',{method:'POST',body:JSON.stringify({key:entry.key,...body}),
      headers:{'x-token':key,'content-type':'application/json'}});
    const data=await r.json();
    a.equal(r.status,code,data.error||'store package');
    return data.package;
  };
  const first=await post();
  a.match(first.readme,/store preview/);
  a.equal(first.whatsNew.title,'New');
  const original=await require('../hub/app-store-local').localPackage({local:folder});
  a.equal(first.digest,original.digest);
  put('README.md','changed');
  await post({digest:first.digest},409);
  const {digest}=await post();
  await post({digest,settings:{PORT:'bad'}},400);
  const settings={PORT:'8080',KEY:'fixture-only'};
  const app=await post({digest,settings});
  a.equal(app.updated,false);
  await post({digest,settings},400);
  await require('./native-store-upgrade.cjs')({h,app,dir,post,manifest,write,put});
  console.log('PASS local review, digest recheck, settings, install, upgrade and data preservation');
};
