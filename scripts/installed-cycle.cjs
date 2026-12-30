'use strict';
const {spawn,execFileSync}=require('node:child_process');
const path=require('node:path'),assert=require('node:assert/strict'),fs=require('node:fs');
const wait=require('node:timers/promises').setTimeout;

function verify(id,exe){
  const pids=[id.pid,id.ptyPid];
  assert.ok(pids.every(pid=>Number.isSafeInteger(pid)&&pid>0));
  const out=execFileSync('powershell.exe',['-NoProfile','-Command',
    "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-CimInstance Win32_Process -Filter 'ProcessId="+id.pid+
    " OR ProcessId="+id.ptyPid+"' | Select-Object ProcessId,ExecutablePath,CommandLine,ParentProcessId | ConvertTo-Json -Compress"
  ],{windowsHide:true,encoding:'utf8'});
  const rows=JSON.parse(out);
  assert.equal(rows.length,2);
  for(const [pid,parent,image] of [[id.pid,process.pid,exe],[id.ptyPid,id.pid,path.join(path.dirname(exe),'ptyhost.exe')]]){
    const p=rows.find(row=>row.ProcessId===pid);
    assert.ok(p&&p.ExecutablePath===image&&p.CommandLine.includes(path.basename(image))&&p.ParentProcessId===parent);
  }
}

module.exports=async function cycle({exe,hub,env,port,pty}){
  const child=spawn(exe,[],{cwd:hub,env,windowsHide:true,stdio:'ignore'});
  const base='http://127.0.0.1:'+port;
  let id,headers;
  const get=(url,init={})=>fetch(base+url,{headers,signal:AbortSignal.timeout(5000),...init});
  for(let n=0;n<120;n++){
    if(child.exitCode!==null)throw Error('Startup exit '+child.exitCode);
    try{
      headers={'x-token':fs.readFileSync(path.join(hub,'.token'),'utf8').trim()};
      id=await (await get('/api/desktop/identity')).json();
      if(id.ptyPid)break;
    }catch{}
    await wait(250);
  }
  assert.equal(id?.pid,child.pid);
  assert.equal(id.ptyPort,pty);
  try{
    assert.equal((await get('/api/overview',{headers:{}})).status,401);
    const {services}=await (await get('/api/overview')).json();
    assert.equal(services.ptyHost.ok,true);
    assert.equal(services.hub.runtime,'rust');
    const {projects}=await (await get('/api/projects')).json();
    assert.ok(projects.find(p=>p.id==='test1')?.pausedAt);
    const app=await (await get('/app.js')).text();
    const label=env.ACH_LANG==='ko'?'터미널 · 프로젝트 · 전체 대화 검색':'Terminals · Projects · All chats';
    assert.ok(app.includes(label),'Dashboard language '+env.ACH_LANG);
    console.log('Authenticated project read passed',child.pid,id.ptyPid);
    await require('./installed-library.cjs')(get,headers,hub,env.ACH_LANG);
    await require('./installed-ui.cjs')(base,headers,env.ACH_LANG);
  }finally{
    verify(id,exe);
    const r=await get('/api/desktop/shutdown',{method:'POST',
      headers:{...headers,'x-ccd-desktop-pid':String(id.pid),'content-type':'application/json'},
      body:JSON.stringify({ptyPid:id.ptyPid,stopPty:true})});
    assert.ok((await r.json()).ok);
    for(let i=0;i<50&&child.exitCode===null;i++)await wait(200);
    assert.equal(child.exitCode,0);
    await wait(500);
  }
};
