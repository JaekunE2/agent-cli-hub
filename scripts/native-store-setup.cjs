'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
module.exports=async({h,dir,key,call})=>{
  const folder=path.join(dir,'setup fixture'),script=path.join(folder,'setup.ps1');
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(folder,'app.json'),JSON.stringify({
    id:'setup-test',name:'설치 확인',version:'1',requires:{ccd:'>=1'},
    settings:[{key:'OUTPUT_DIR',type:'path',default:'{{APP_DIR}}'},
      {key:'MODE',type:'text',required:true},{key:'HIDDEN',type:'secret'}]
  }));
  fs.writeFileSync(script,'exit 17\r\n');
  await call({source:folder});
  const entry=(await call()).entries.find(e=>e.repo===folder);
  const read=()=>JSON.parse(fs.readFileSync(path.join(dir,'data/apps.json'))).apps.find(a=>a.storeSource?.key===entry.key);
  async function post(digest,status=200){
    const response=await h.api('apps-store/package',{method:'POST',
      headers:{'x-token':key,'content-type':'application/json'},
      body:JSON.stringify({key:entry.key,digest,settings:{MODE:'ok',HIDDEN:'fixture-only'}})});
    a.equal(response.status,status);
    const data=await response.json();
    a.ok(!JSON.stringify(data).includes('fixture-only'));
    return data.package;
  }
  const preview=await post();
  a.equal(preview.hasSetup,true);
  a.equal(read(),undefined);
  await post(preview.digest,400);
  a.equal(read(),undefined);
  if(process.platform!=='win32')return;
  fs.writeFileSync(script,[
    'if ($env:OUTPUT_DIR -ne $PSScriptRoot -or $env:HUB_APP_DIR -ne $PSScriptRoot) {exit 11}',
    'if ($env:CCD_PORT -or $env:HIDDEN -or $env:MODE -ne "ok") {exit 12}',
    '[IO.File]::WriteAllText("$PSScriptRoot\\setup.ok", "ok")',
    'exit 0'
  ].join('\r\n'));
  await post(preview.digest,409);
  const result=await post((await post()).digest);
  a.equal(result.hasSetup,true);
  a.equal(result.setupRun.status,'ok');
  a.equal(result.setupRun.stdout,'');
  a.equal(result.setupRun.stderr,'');
  const installed=read();
  a.ok(installed.cwd.startsWith(dir+path.sep));
  a.equal(fs.readFileSync(path.join(installed.cwd,'setup.ok'),'utf8'),'ok');
  a.equal(fs.existsSync(path.join(folder,'setup.ok')),false);
  console.log('PASS setup confirmation, isolation, stale digest and exit status');
};
