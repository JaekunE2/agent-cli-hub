'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {once}=require('node:events');
const {spawn}=require('node:child_process');
const {port,wait}=require('./side-hub-fixture.cjs');

for(const code of [0,23])test('Windows Hub observer records exit code '+code,{skip:process.platform!=='win32'},async t=>{
  const temp=fs.realpathSync(os.tmpdir());
  const dir=fs.mkdtempSync(path.join(temp,'hub-exit-'));
  t.after(async()=>{
    assert.equal(path.dirname(fs.realpathSync(dir)),temp);
    // The observer can still hold its working directory just after writing the exit event.
    await fs.promises.rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:120});
  });
  const p=await port();
  for(const file of ['hub-supervisor.js','hub-restart-watch.js','watch-server-exit.ps1']){
    const source=fs.readFileSync(path.join(__dirname,'..',file),'utf8');
    fs.writeFileSync(path.join(dir,file),source.replaceAll('7777',String(p)));
  }
  const run=`
    const stop=require('./hub-supervisor')(${p},()=>{});
    process.once('message',()=>{
      if(!${code})stop();
      setTimeout(()=>process.exit(${code}),160);
    });
    setTimeout(()=>process.exit(81),9000);
  `;
  const child=spawn(process.execPath,['-e',run],{cwd:dir,detached:true,windowsHide:true,stdio:['ignore','ignore','ignore','ipc'],
    env:{...process.env,CCD_RESTART_TIMES:Array(3).fill(Date.now()).join(',')}});
  const exiting=once(child,'exit');
  const log=path.join(dir,'hub-process-exit.log');
  // PowerShell's Add-Content can hold the log exclusively until it flushes the line.
  const event=tag=>wait(()=>{
    try {
      return fs.readFileSync(log,'utf8').split(/\r?\n/).find(line=>line.includes('['+tag+'] pid='+child.pid+' '));
    } catch(e) {
      if(e.code!=='EBUSY' && e.code!=='ENOENT')throw e;
    }
  });
  await event('watching');
  child.send('finish');
  assert.equal((await exiting)[0],code);
  const line=await event('exit-observed');
  assert.ok(line.includes('code='+code+' hex=0x'+code.toString(16).padStart(8,'0').toUpperCase()));
});
