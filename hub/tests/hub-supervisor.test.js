'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),net=require('node:net');
const {once}=require('node:events'),{spawn}=require('node:child_process');
const {setTimeout:delay}=require('node:timers/promises');
const {recent,vacant}=require('../hub-restart-watch');

test('never replace an occupied listener, discard expired restart attempts',async()=>{
  const s=net.createServer().listen(0,'127.0.0.1');
  await once(s,'listening');
  try{assert.equal(await vacant(s.address().port),false);}finally{s.close();}
  assert.deepEqual(recent('1000,1001,500000',601000),[1001,500000]);
});

for(const reason of ['planned','lost','limit'])test('isolated Hub supervision '+reason,async t=>{
  const dir=fs.mkdtempSync(path.join(require('os').tmpdir(),'hub-guard-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true,maxRetries:5}));
  const {port,wait}=require('./side-hub-fixture.cjs');
  const p=await port();
  for(const file of ['hub-supervisor.js','hub-restart-watch.js']){
    const js=fs.readFileSync(path.join(__dirname,'..',file),'utf8');
    fs.writeFileSync(path.join(dir,file),js.replaceAll('7777',String(p)));
  }
  fs.writeFileSync(path.join(dir,'server.js'),"require('fs').appendFileSync('boot',process.env.CCD_RECOVERY_FROM || 'missing')");
  const command=`
    const stop=require('./hub-supervisor')(${p},tag=>{
      if(tag!=='supervisor-ready')return;
      if('${reason}'==='planned')stop();
      setTimeout(()=>process.exit('${reason}'==='planned'?0:12),120);
    });
    setTimeout(()=>process.exit(4),5000);
  `;
  const child=spawn(process.execPath,['-e',command],{cwd:dir,windowsHide:true,env:{
    ...process.env,CCD_RESTART_TIMES:reason==='limit'?Array(3).fill(Date.now()).join(','):''
  }});
  assert.equal((await once(child,'exit'))[0],reason==='planned'?0:12);
  const log=path.join(dir,'server.log'),boot=path.join(dir,'boot');
  await wait(()=>fs.existsSync(log)&&fs.readFileSync(log,'utf8').includes(
    {planned:'planned-stop',lost:'restarted pid=',limit:'restart-limit'}[reason]));
  if(reason==='lost')await wait(()=>fs.existsSync(boot));
  await delay(100);
  if(reason==='lost'){
    const fields=fs.readFileSync(boot,'utf8').split(',');
    assert.equal(fields.length,2);
    assert.equal(Number(fields[0]),child.pid);
    assert.ok(Math.abs(Date.now()-Number(fields[1]))<60000);
  }else assert.equal(fs.existsSync(boot),false);
});
