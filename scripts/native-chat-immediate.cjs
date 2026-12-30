'use strict';
const fs=require('node:fs'),{randomUUID}=require('node:crypto');
const assert=require('node:assert/strict'),wait=require('node:timers/promises').setTimeout;
function cli(file,mode){
  const text='Review the second browser fixture.';
  const out=body=>process.stdout.write('\x1b[2J\x1b[H'+body);
  const save=data=>require('node:fs').appendFileSync(file,data);
  process.stdin.setRawMode(true);
  process.stdin.on('data',b=>{
    save(b);
    if(b.includes(text)){
      if(mode==='agy')out('▸ /plan Review the second browser… (Alt+M to send immediately)\r\n> ');
      else if(mode==='other')out('▸ not this message (Alt+M to send immediately)\r\n> ');
      else if(mode==='codex')out('Queued: '+text+'\r\nEsc to interrupt\r\nTab to steer\r\n› ');
      else out('Queued: '+text+'\r\nEsc to interrupt\r\nPress up to edit\r\n❯ ');
    }else if(b.toString()==='\x1b')out(mode==='confirm'?'Would you like to run?\r\nEnter to confirm\r\n❯ ':'❯ '+text);
  });
  save('');out('Fixture ready\r\n> ');
  setTimeout(()=>process.exit(0),3100);
}
module.exports=async({host,api,dir,wait:until})=>{
  await Promise.all(['agy','other','claude','confirm','codex'].map(async mode=>{
    const id='immediate-'+mode,sessionId=randomUUID(),file=dir+'/'+id;
    const agent=mode==='other'?'agy':mode==='confirm'?'claude':mode;
    const code='('+cli+')("'+id+'","'+mode+'")';
    const t=await host('spawn',{id,cmd:process.execPath,args:['-e',code],cwd:dir,meta:{agent,sessionId}});
    await until(async()=> (await host('buf?id='+id)).buf.includes('Fixture ready'));
    const text='Review the second browser fixture.';
    const send=async retry=>api('send',{id,expectedStartedAt:t.startedAt,expectedSessionId:sessionId,
      text,submit:true,immediate:true,resendIfMissing:retry,deliveryId:randomUUID()});
    await send(false);
    await until(()=>fs.readFileSync(file,'utf8').includes(text));
    await wait(210);
    if(agent!=='agy')await send(true);
    await wait(480);
    const raw=fs.readFileSync(file,'utf8');
    assert.equal(raw.split(text).length,2,mode);
    const expected={agy:'\x1bm',other:'',codex:'\t',claude:'\x1b\r',confirm:'\x1b'};
    assert.equal(raw.slice(raw.indexOf('\r')+1),expected[mode],mode);
  }));
  console.log('PASS immediate AGY + Codex + Claude, no duplicate, unrelated queue and approval protected');
};
