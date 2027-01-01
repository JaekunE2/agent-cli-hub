'use strict';
const {spawn,execFileSync}=require('node:child_process');
const {once}=require('node:events'),fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
let bin;
const verify=(id,port,launcher=process.pid,folder=bin)=>{
  const command=`$ErrorActionPreference='Stop'
    $verify={
${fs.readFileSync('desktop/src/verify-process.ps1','utf8')}
    }
    & $verify
    $env:CCD_VERIFY_PID=$env:TEST_PTY_PID
    $env:CCD_VERIFY_SCRIPT=$env:TEST_PTY_EXE
    $env:CCD_VERIFY_PORT=$env:TEST_PTY_PORT
    $env:CCD_VERIFY_LAUNCHER='0'
    & $verify`;
  const actual=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',command],{
    windowsHide:true,encoding:'utf8',env:{...process.env,CCD_VERIFY_PID:String(id.pid),
      CCD_VERIFY_SCRIPT:path.join(folder,'hub-server.exe'),CCD_VERIFY_PORT:String(port),
      CCD_VERIFY_LAUNCHER:String(launcher),TEST_PTY_PID:String(id.ptyPid),
      TEST_PTY_EXE:path.join(folder,'ptyhost.exe'),TEST_PTY_PORT:String(id.ptyPort)}});
  assert.deepEqual(actual.trim().split(/\s+/).map(Number),[id.pid,id.ptyPid]);
};
module.exports=async function start(cwd,key,existing,usageUrl,isolatedHome=false,installedKit=false){
  bin??=require('./native-dev-executables.cjs')(require('./native-check-assets.cjs')().bin);
  const env={...process.env,...(isolatedHome?{USERPROFILE:cwd,HOME:cwd,RH_PROJECTS_ROOT:path.join(cwd,'.research'),APPDATA:cwd,LOCALAPPDATA:installedKit?process.env.LOCALAPPDATA:cwd,CODEX_HOME:path.join(cwd,'.codex')}:{}),CCD_PORT:'0',CCD_USAGE_URL:usageUrl||'disabled',CCD_USAGE_RESTART:'0',CCD_PTY_PORT:'0'};
  const active=isolatedHome==='side'||isolatedHome==='schedules'?'0':'1';
  const schedules=isolatedHome==='schedules'?'1':active;
  Object.assign(env,{CCD_AUTOPILOT:active,CCD_RECOVER:active,CCD_CALENDAR_WRITE:schedules,
    CCD_SCHEDULES:schedules,CCD_GPU_GRANT:'0',CCD_TELEGRAM:'0'});
  if(isolatedHome==='research'){
    delete env.RH_PROJECTS_ROOT;
    delete env.CCD_HARNESS;
  }
  if(!isolatedHome)env.CCD_NATIVE_RELAY='0';
  delete env.CCD_PTY_PID;
  delete env.CCD_RECOVERY_FROM;
  if(existing?.recoveryFrom){
    env.CCD_DESKTOP_LAUNCHER='1';
    env.CCD_RECOVERY_FROM=existing.recoveryFrom;
  }
  if(existing){
    env.CCD_PTY_PORT=String(existing.ptyPort);
    if(existing.ptyPid)env.CCD_PTY_PID=String(existing.ptyPid);
  }
  // The PTY can outlive the test. Forward diagnostics without leaking the runner's pipe.
  const child=spawn(path.join(bin,'hub-server.exe'),[],{env,cwd,windowsHide:true,stdio:['ignore','pipe','pipe']});
  child.stderr.pipe(process.stderr,{end:false});
  child.stderr.unref();
  const exit=once(child,'exit');
  const port=Number(await Promise.race([once(child.stdout,'data').then(([v])=>v.toString().trim()),
    exit.then(()=>{throw Error('Hub failed to start')})]));
  assert(port>0&&port<=65535);
  const base='http://127.0.0.1:'+port;
  const api=(url,options={})=>fetch(base+'/api/'+url,{headers:{'x-token':key},...options});
  const id=await (await api('desktop/identity')).json();
  const stop=async(stopPty,expectBlocked=false)=>{
    assert.equal(child.pid,id.pid);
    verify(id,port);
    const res=await api('desktop/shutdown',{method:'POST',
      headers:{'x-token':key,'x-ccd-desktop-pid':String(child.pid),'content-type':'application/json'},
      body:JSON.stringify({ptyPid:id.ptyPid,stopPty})});
    if(expectBlocked){assert.equal(res.status,409);return res.json()}
    assert.equal(res.status,200);
    assert.equal((await exit)[0],0);
    if(stopPty){
      const result=execFileSync('powershell.exe',['-NoProfile','-Command',
        '$p=Get-Process -Id '+id.ptyPid+' -ErrorAction SilentlyContinue; if($p -and !$p.WaitForExit(5000)){exit 1};exit 0'],
        {windowsHide:true});
      assert.equal(result.length,0);
    }
  };
  return {api,id,port,stop};
};
module.exports.verify=verify;
