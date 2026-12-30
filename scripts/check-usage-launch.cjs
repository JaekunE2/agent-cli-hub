'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {createRequire}=require('node:module');
const test=require('node:test');
const file='hub/account-switch.js',load=createRequire(path.resolve(file));
const source=require('./native-bindings.cjs')(file,fs.readFileSync(file,'utf8'));
test('Packaged Hub launches one native usage process and respects external configuration',async t=>{
  const root=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'usage 한글 '));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  for(const d of ['hub','ai-usage','runtime','external'])fs.mkdirSync(path.join(root,d));
  const exe=path.join(root,'runtime/ai-usage.exe');
  fs.writeFileSync(exe,'');
  fs.writeFileSync(path.join(root,'external/server.js'),'');
  let online=false;
  const calls=[];
  class UsageClient{
    local(){return true}
    clear(){}
    async check(){return JSON.stringify({ok:online,state:online?'online':'offline'})}
  }
  const spawn=(cmd,args,opts)=>{
    calls.push([cmd,args,opts.cwd,opts.env.PORT]);online=true;
    return Object.assign(new (require('node:events').EventEmitter)(),{unref(){}});
  };
  const mod={exports:{}};
  new Function('module','require','__dirname',source)(mod,
    id=>id==='../runtime/hub-native.node'?{UsageClient}:id==='child_process'?{spawn}:load(id),path.resolve('hub'));
  for(const target of ['ai-usage','external']){
    online=false;
    process.env.CCD_USAGE_DIR=path.join(root,target);
    process.env.CCD_USAGE_URL='http://127.0.0.1:14877';
    const service=mod.exports.createAccountSwitchService({baseDir:path.join(root,'hub'),config:{},
      CA:load('./codex-accounts'),instance:{},sleep:async()=>{},overviewStale(){}});
    const a=service.startUsageServer(),b=service.startUsageServer();
    assert.equal(a,b);
    assert.equal((await a).started,true);
    assert.equal((await service.startUsageServer()).alreadyRunning,true);
  }
  assert.deepEqual(calls[0],[exe,[],path.join(root,'ai-usage'),'14877']);
  assert.equal(calls.length,2);
  assert.equal(calls[1][0],process.execPath);
  assert.equal(calls[1][1].at(-1),path.join(root,'external/server.js'));
});
