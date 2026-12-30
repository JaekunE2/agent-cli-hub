'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const assert=require('node:assert/strict'),{once}=require('node:events');
const {spawn,execFileSync}=require('node:child_process');
module.exports=async function start(exe,key){
  const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'hub-native-pty-'));
  fs.writeFileSync(path.join(cwd,'.token'),key,{flag:'wx',mode:0o600});
  const child=spawn(exe,[],{cwd,env:{...process.env,CCD_PTY_PORT:'0'},windowsHide:true,stdio:['ignore','pipe','inherit']});
  const exit=once(child,'exit');
  const port=Number(await Promise.race([once(child.stdout,'data').then(([b])=>b.toString().trim()),
    exit.then(()=>{throw Error('Native PTY exited before bind')})]));
  assert(Number.isInteger(port)&&port>0&&port<=65535);
  const base='http://127.0.0.1:'+port,headers={'x-token':key};
  const info=async()=> (await fetch(base+'/info',{headers})).json();
  assert.equal((await info()).runtime,'rust');
  return {port,async close(){
    const data=await info();
    assert.equal(data.pid,child.pid);
    assert.ok(data.terms.every(t=>t.exited!==null));
    const raw=execFileSync('powershell.exe',['-NoProfile','-Command',
      "[Console]::OutputEncoding=[Text.Encoding]::UTF8; Get-CimInstance Win32_Process -Filter 'ProcessId="+child.pid+
      "' | Select-Object ExecutablePath,CommandLine,ParentProcessId | ConvertTo-Json -Compress"
    ],{windowsHide:true,encoding:'utf8'});
    const p=JSON.parse(raw.trim());
    assert.equal(p.ParentProcessId,process.pid);
    assert.equal(p.ExecutablePath.toLowerCase(),exe.toLowerCase());
    assert.equal(p.CommandLine.trim().replace(/^"|"$/g,'').toLowerCase(),exe.toLowerCase());
    const checked=execFileSync('powershell.exe',['-NoProfile','-NonInteractive','-Command',
      fs.readFileSync(path.resolve('desktop/src/verify-process.ps1'),'utf8')],{windowsHide:true,encoding:'utf8',
      env:{...process.env,CCD_VERIFY_PID:String(child.pid),CCD_VERIFY_SCRIPT:exe,CCD_VERIFY_PORT:String(port),CCD_VERIFY_LAUNCHER:'0'}});
    assert.equal(Number(checked.trim()),child.pid);
    const r=await fetch(base+'/shutdown-if-idle',{method:'POST',headers,body:JSON.stringify({expectedPid:child.pid})});
    assert.equal(r.status,200);
    assert.equal((await exit)[0],0);
    fs.unlinkSync(path.join(cwd,'.token'));
    fs.rmdirSync(cwd);
  }};
};
