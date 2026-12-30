'use strict';
const a=require('node:assert/strict'),path=require('node:path');
const {verify}=require('./native-server-fixture.cjs');
module.exports=async({first,started,up,get,bin,port,done})=>{
  const id=await (await get('/api/desktop/identity')).json();
  a.equal(id.pid,started.pid);
  a.equal(path.resolve(started.exe),path.join(bin,'hub-server.exe'));
  a(first.pid>0);
  try{
    if(path.basename(bin).toLowerCase()==='runtime'){
      const report=await (await get('/api/system/verify-integrity',{signal:AbortSignal.timeout(120000)})).json();
      a.equal(report.mode,'installed');
      a.equal(report.ok,true,JSON.stringify({missing:report.missing,modified:report.modified}));
      const manifest=JSON.parse(require('node:fs').readFileSync(path.join(bin,'../integrity.json')));
      a.equal(report.checked,manifest.length);
      a.equal(report.okCount,manifest.length);
      console.log('Installed integrity passed:',report.checked);
    }
    const second=up();
    a.equal(second.status,0,second.stderr);
    a.equal(JSON.parse(second.stdout).alreadyRunning,true);
    for(const asset of ['','app.js',...Object.keys(require('./browser-vendor.json'))]){
      const r=await get('/'+asset);
      a.equal(r.status,200,asset);
      a((await r.arrayBuffer()).byteLength>0,asset);
    }
    for(const name of require('./native-office-assets.cjs').formats){
      const r=await get('/office-editor.js?format='+name);
      a.equal(r.status,200,name);
      a.equal(r.headers.get('x-hub-editor'),name);
      a((await r.arrayBuffer()).byteLength>0,name);
    }
  }finally{
    verify(id,port,first.pid,bin);
    const r=await get('/api/desktop/shutdown',{method:'POST',
      headers:{'x-ccd-desktop-pid':String(id.pid),'content-type':'application/json'},
      body:JSON.stringify({ptyPid:id.ptyPid,stopPty:true})});
    a.equal(r.status,200);
    require('node:child_process').execFileSync('powershell.exe',['-NoProfile','-Command',
      'foreach($procId in @('+Number(id.pid)+','+Number(id.ptyPid)+')){'+
      '$p=Get-Process -Id $procId -ErrorAction SilentlyContinue; if($p -and !$p.WaitForExit(10000)){exit 1}};exit 0'],
      {windowsHide:true});
    done();
  }
  console.log('Native cold start, repeat launch, vendor and Office assets passed');
};
