'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const cp=require('node:child_process');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');

test('Git events detect changes, expire idle watches and resume on review',async t=>{
 const cwd=fs.mkdtempSync(path.join(os.tmpdir(),'hub-watch-'));
 t.after(()=>fs.rmSync(cwd,{recursive:true,force:true}));
 cp.execFileSync('git',['init','-q'],{cwd,windowsHide:true});
 let tick,now=Date.now(),calls=0;
 t.mock.method(global,'setInterval',fn=>{tick=fn;return {unref(){}}});
 t.mock.method(Date,'now',()=>now);
 const spawn=cp.ChildProcess.prototype.spawn;
 t.mock.method(cp.ChildProcess.prototype,'spawn',function(opts){
   if(opts.file==='git')calls++;
   return spawn.call(this,opts);
 });
 const events=[];
 const watch=require('../hub-event-sampling').watchHubEvents({
   events:{hasClients:()=>true,publish:key=>{if(key==='git')events.push(key)}},
   overview:()=>({}),gpu:()=>({}),recent:()=>[],notify:{sample(){}}
 });
 watch(cwd);
 await tick();
 fs.writeFileSync(path.join(cwd,'a'),'a');
 now+=10000;
 await tick();
 assert.equal(events.length,1);
 now+=60000;
 await tick();
 assert.equal(calls,2);
 watch(cwd);
 now+=10000;
 await tick();
 assert.equal(calls,3);
});
