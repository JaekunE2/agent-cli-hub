'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
module.exports=async({h,dir,key})=>{
  const root=path.join(dir,'검사 폴더'),file=path.join(root,'app.json');
  fs.mkdirSync(root);
  async function inspect(repo=root,remote=false){
    const res=await h.api('apps-store/inspect',{method:'POST',body:JSON.stringify({repo}),
      headers:{'x-token':key,'content-type':'application/json',...(remote?{'x-real-ip':'192.0.2.1'}:{})}});
    a.equal(res.status,remote?403:200);
    return res.json();
  }
  await inspect(root,true);
  a.equal((await inspect()).manifest,null);
  a.equal((await inspect('invalid::repo')).valid,false);
  const select={key:'CLI',type:'select',options:[{value:'codex'},{value:'agy'}],default:'codex'};
  const account={key:'CLI_ACCOUNT',type:'cli-account',cliSetting:'CLI'};
  const write=extra=>fs.writeFileSync(file,JSON.stringify({
    id:'test_app',name:'샘플',description:'설명',requires:{ccd:'>=1.0.0'},
    settings:[account,select],env:{internal:'private'},...extra
  }));
  write({});
  const result=await inspect();
  a.equal(result.valid,true);
  a.equal(result.manifest.name,'샘플');
  a.equal(result.manifest.env,undefined);
  a.equal(result.release,null);
  a.ok(result.checks.some(c=>c.label==='아이콘'&&!c.pass&&c.optional));
  for(const [patch,label] of [
    [{id:'Bad'},'앱 ID'],[{type:'other'},'유형'],[{name:''},'이름·설명'],[{requires:{}},'CCD 요구 사항'],
    [{path:'C:\\Users\\example\\dir'},'개인 경로 없음'],
    [{settings:[select,select]},'설치 설정'],
    [{settings:[{...select,default:'missing'}]},'설치 설정'],
    [{settings:[{...select,options:[{value:'codex'},{value:'codex'}]}]},'설치 설정'],
    [{settings:[account]},'설치 설정'],
    [{settings:[select,{...account,default:'foo'}]},'설치 설정'],
    [{settings:[{...select,options:[{value:'codex'},{value:'wrong'}]},account]},'설치 설정']
  ]){
    write(patch);
    const value=await inspect();
    a.equal(value.valid,false,label);
    a.ok(value.checks.some(c=>c.label===label&&!c.pass&&!c.optional),label);
  }
  fs.writeFileSync(file,' '.repeat(128*1024)+'{}');
  a.equal((await inspect()).manifest,null);
};
