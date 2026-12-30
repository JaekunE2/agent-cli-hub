'use strict';
const {spawn,execFileSync}=require('node:child_process');
const {once}=require('node:events'),crypto=require('node:crypto'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict');
const bin=require('./native-dev-executables.cjs')(require('./native-check-assets.cjs')().bin);
const KEYS=['CCD_CALENDAR_WRITE','CCD_SCHEDULES','CCD_GPU_GRANT'];

// Spawns hub-server.exe directly because native-server-fixture.cjs unconditionally
// overrides CCD_CALENDAR_WRITE, CCD_SCHEDULES, and CCD_GPU_GRANT (forcing GPU grant to '0').
async function startSide(cwd,key,overrides){
  const saved={};
  for(const k of KEYS){
    saved[k]=Object.prototype.hasOwnProperty.call(process.env,k)?process.env[k]:undefined;
    delete process.env[k];
  }
  let child,exit;
  try{
    const env={...process.env,USERPROFILE:cwd,HOME:cwd,RH_PROJECTS_ROOT:path.join(cwd,'.research'),
      APPDATA:cwd,LOCALAPPDATA:cwd,CODEX_HOME:path.join(cwd,'.codex'),
      CCD_PORT:'0',CCD_PTY_PORT:'0',CCD_USAGE_URL:'disabled',CCD_USAGE_RESTART:'0',
      CCD_AUTOPILOT:'0',CCD_RECOVER:'0',CCD_TELEGRAM:'0',CCD_NATIVE_RELAY:'0',
      ...overrides};
    delete env.CCD_PTY_PID;
    delete env.CCD_RECOVERY_FROM;
    child=spawn(path.join(bin,'hub-server.exe'),[],{env,cwd,windowsHide:true,stdio:['ignore','pipe','inherit']});
    exit=once(child,'exit');
  }finally{
    for(const k of KEYS){
      if(saved[k]===undefined)delete process.env[k];
      else process.env[k]=saved[k];
    }
  }
  const port=Number(await Promise.race([once(child.stdout,'data').then(([v])=>v.toString().trim()),
    exit.then(()=>{throw Error('Hub failed to start')})]));
  assert(port>0&&port<=65535&&port!==7777,'expected ephemeral side port != 7777, got '+port);
  const base='http://127.0.0.1:'+port;
  const api=(url,options={})=>fetch(base+'/api/'+url,{...options,headers:{'x-token':key,...options.headers}});
  const id=await (await api('desktop/identity')).json();
  const stop=async()=>{
    assert.equal(child.pid,id.pid);
    const res=await api('desktop/shutdown',{method:'POST',
      headers:{'x-ccd-desktop-pid':String(child.pid),'content-type':'application/json'},
      body:JSON.stringify({ptyPid:id.ptyPid,stopPty:true})});
    assert.equal(res.status,200);
    assert.equal((await exit)[0],0);
    execFileSync('powershell.exe',['-NoProfile','-Command',
      '$p=Get-Process -Id '+id.ptyPid+' -ErrorAction SilentlyContinue; if($p -and !$p.WaitForExit(5000)){exit 1};exit 0'],
      {windowsHide:true});
  };
  return {api,port,stop};
}

async function runCase(label,overrides,check){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'hub-instance-'));
  const key=crypto.randomBytes(32).toString('hex');
  let host;
  try{
    fs.writeFileSync(path.join(dir,'.token'),key,{flag:'wx',mode:0o600});
    fs.writeFileSync(path.join(dir,'config.json'),'{}');
    host=await startSide(dir,key,overrides);
    await check(host,dir);
    console.log('PASS '+label);
  }finally{
    if(host)await host.stop();
    fs.rmSync(dir,{recursive:true,force:true});
  }
}

async function main(){
  const post=(host,url,body)=>host.api(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  // Run 1: default side-instance env (flags unset; dashboard/home.rs returns 503 when read-only)
  await runCase('default side instance stays read-only',{},async(host,dir)=>{
    const schedules=await host.api('schedules');
    assert.equal(schedules.status,200);
    assert.equal((await schedules.json()).capabilities.readOnly,true);
    const add=await post(host,'calendar/task/add',{title:'side-blocked-task',date:'2026-12-30'});
    assert.equal(add.status,503);
    assert.equal(fs.existsSync(path.join(dir,'data','todo.md')),false);
    const gpu=await host.api('gpu');
    assert.equal(gpu.status,200);
    assert.equal((await gpu.json()).readOnly,true);
  });
  // Run 2: explicit opt-in flags enabled on a side instance
  await runCase('side instance honors explicit opt-in flags',
    {CCD_CALENDAR_WRITE:'1',CCD_SCHEDULES:'1',CCD_GPU_GRANT:'1'},async(host,dir)=>{
      const schedules=await host.api('schedules');
      assert.equal(schedules.status,200);
      assert(!(await schedules.json()).capabilities.readOnly,'expected schedules capabilities.readOnly to be falsy');
      const gpu=await host.api('gpu');
      assert.equal(gpu.status,200);
      assert.equal((await gpu.json()).readOnly,false);
      const title='side-opt-in-task';
      const add=await post(host,'calendar/task/add',{title,date:'2026-12-30'});
      assert.equal(add.status,200);
      const todo=fs.readFileSync(path.join(dir,'data','todo.md'),'utf8');
      assert(todo.includes(title),'expected data/todo.md to contain '+title);
    });
}

main().catch(e=>{console.error(e);process.exitCode=1});
