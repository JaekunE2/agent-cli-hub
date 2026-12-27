'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');

test('automatic and manual recovery share one launch; never launch on a slow or unexpected response',async t=>{
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-meter-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  fs.writeFileSync(path.join(dir,'server.js'),'');
  const url='http://127.0.0.1:14877';
  process.env.CCD_USAGE_URL=url;
  process.env.CCD_USAGE_DIR=dir;
  let mode='delay',launches=0;
  t.mock.method(global,'fetch',async address=>{
    assert.equal(address,url+'/api/meta');
    if(mode==='delay')throw Object.assign(Error(),{name:'TimeoutError'});
    if(mode==='offline')throw Object.assign(Error(),{cause:{code:'ECONNREFUSED'}});
    return {ok:true,json:()=>mode==='up'?{shareMode:false,readOnly:false}:{}};
  });
  t.mock.method(require('node:child_process'),'spawn',(_exe,args,opts)=>{
    launches++;
    assert.equal(args.at(-1),path.join(dir,'server.js'));
    assert.equal(opts.env.PORT,'14877');
    mode='up';
    const child=new (require('node:events').EventEmitter)();
    child.unref=()=>{};
    return child;
  });
  const hub={baseDir:dir,config:{},CA:require('../codex-accounts'),instance:{usageRestart:true},sleep:async()=>{},overviewStale:()=>{}};
  const service=require('../account-switch').createAccountSwitchService(hub);
  assert.equal((await service.startUsageServer()).ok,false);
  mode='other';
  assert.equal((await service.startUsageServer()).ok,false);
  assert.equal(launches,0);
  mode='offline';
  assert.equal(await service.checkUsageServer(true),false);
  const calls=[service.startUsageServer(),service.startUsageServer()];
  assert.equal(calls[0],calls[1]);
  assert.equal((await calls[0]).started,true);
  assert.equal((await service.startUsageServer()).alreadyRunning,true);
  assert.equal(service.usageHealth().state,'online');
  mode='offline';
  await service.checkUsageServer(true);
  await new Promise(r=>setTimeout(r,400));
  assert.equal(launches,1);
});
