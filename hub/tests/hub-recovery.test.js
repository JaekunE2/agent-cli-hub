'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const errors=require('../hub-error-log'),recovery=require('../hub-recovery');
function root(t){
  const dir=fs.mkdtempSync(path.join(require('os').tmpdir(),'hub-record-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  return dir;
}
test('errors grouped, credentials removed, open append handle still works after rotation',t=>{
  const file=path.join(root(t),'server.log');
  let now=1000;
  const log=errors(file,()=>now);
  for(let i=0;i<1000;i++)log.report('http-response','reset ?t=private');
  assert.equal(log.latest().count,1000);
  now+=60000;
  log.flush();
  const text=fs.readFileSync(file,'utf8');
  assert.match(text,/count=1000/);
  assert.doesNotMatch(text,/private/);
  assert.equal(text.trim().split('\n').length,2);
  const fd=fs.openSync(file,'a');
  try {errors.rotate(file,10);fs.writeSync(fd,'new');}finally{fs.closeSync(fd);}
  assert.equal(fs.readFileSync(file+'.previous.log','utf8'),text);
  assert.equal(fs.readFileSync(file,'utf8'),'new');
  assert.doesNotThrow(()=>log.report('unhandledRejection',Object.create(null)));
});
test('recovery correlates observed PID, port, boot and readiness without copying logs',t=>{
  const dir=root(t),time=Date.now(),iso=new Date(time).toISOString();
  const line='['+iso+'] [exit-observed] pid=77 port=7654 watcher=2 code=1 hex=0x00000001 started='+iso;
  fs.writeFileSync(path.join(dir,'hub-process-exit.log'),[line,line.replace('7654','7655').replace('01 started','02 started'),'private'].join('\n'));
  const events=[];
  const d=recovery({root:dir,port:7654,build:'1',from:'77,'+time,log:l=>events.push(l)});
  assert.equal(d.view().exitCode,'0x00000001');
  d.api();d.api();
  assert.equal(events.length,2);
  d.attached({pid:80,node:'v24.0.0',terms:[{exited:0},{exited:null}]});
  assert.equal(d.view().terminalCount,1);
  d.detached();
  assert.ok(d.view().disconnectedAt);
  d.attached({pid:80,terms:[]});
  assert.equal(d.view().disconnectedAt,undefined);
  assert.doesNotMatch(events.join(''),/private/);
});
