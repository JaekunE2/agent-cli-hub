'use strict';
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process');
const assert=require('node:assert/strict');
const setup=path.resolve(process.argv[2]||'dist','Agent-CLI-Hub-Setup.exe');
const sha=file=>require('node:crypto').createHash('sha256').update(fs.readFileSync(file)).digest('hex');
assert.equal(sha(setup),fs.readFileSync(setup+'.sha256','utf8').split(/\s/)[0].toLowerCase());
const temp=fs.mkdtempSync(path.resolve('dist/setup-test-'));
try{
  const source=path.join(temp,'이전 데이터'),dest=path.join(temp,'new install');
  fs.mkdirSync(path.join(source,'data'),{recursive:true});
  const save=(name,value)=>fs.writeFileSync(path.join(source,name),JSON.stringify(value));
  save('session-groups.json',{groups:[{id:'group',name:'Group',note:'Installer note'}]});
  save('data/schedules.json',{schemaVersion:1,seq:1,manualRequests:{},runs:[],schedules:[
    {id:'timer',state:'active',revision:1,trigger:{kind:'event'},nextRunAt:null,target:{}}]});
  const opts={env:{...process.env,TEMP:temp,TMP:temp},windowsHide:true,stdio:'ignore'};
  const run=(migrate=true)=>cp.spawnSync(setup,['/S',...(migrate?['/LOCALFROM="'+source+'"']:[]),'/D='+dest],
    {...opts,windowsVerbatimArguments:true}).status;
  assert.equal(run(),0,'Silent installation with migration');
  const read=file=>JSON.parse(fs.readFileSync(path.join(dest,'hub',file)));
  assert.equal(read('session-groups.json').groups[0].note,'Installer note');
  assert.equal(read('data/schedules.json').schedules[0].state,'paused');
  assert.equal(read('config.json').resumeFavorites,false);
  assert.equal(fs.existsSync(path.join(dest,'hub/.token')),false);
  assert.equal(cp.spawnSync(path.join(dest,'agent-cli-hub.exe'),['--verify-package'],opts).status,0);
  assert.equal(run(),10,'No overwrite on a repeated migration');
  assert.equal(read('session-groups.json').groups[0].note,'Installer note');
  // Keep stale files in different folders to detect a partial update.
  const stamp=path.join(dest,'integrity.json'),page=path.join(dest,'hub/public/index.html');
  const expected=[sha(stamp),sha(page)];
  fs.writeFileSync(stamp,'old manifest');
  fs.writeFileSync(page,'old UI');
  for(const file of [path.join(dest,'runtime/ccd.exe'),page]){
    const held=fs.openSync(file,'r');
    try{
      if(file!==page)assert.equal(run(),10,'Repeated migration takes precedence over a busy CLI');
      assert.equal(run(false),13,'Busy CLI or UI must block before extraction');
      assert.equal(fs.readFileSync(stamp,'utf8'),'old manifest');
      assert.equal(fs.readFileSync(page,'utf8'),'old UI');
    }finally{fs.closeSync(held)}
  }
  assert.equal(run(false),0,'Update after unlocking');
  assert.deepEqual([sha(stamp),sha(page)],expected);
  assert.equal(read('session-groups.json').groups[0].note,'Installer note');
  console.log('PASS NSIS migration, integrity, repeat-install and busy CLI/UI protection');
}finally{fs.rmSync(temp,{recursive:true,force:true,maxRetries:5,retryDelay:300})}
