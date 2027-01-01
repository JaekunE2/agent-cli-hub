'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const {createHash,randomUUID:uuid}=require('node:crypto');
const sha=f=>createHash('sha256').update(fs.readFileSync(f)).digest('hex');
function build(id){
  a.match(id,/^[a-f0-9]{32}$/);
  const dir=path.resolve('dist','candidate-'+id);
  const setup=path.join(dir,'Agent-CLI-Hub-Setup.exe');
  a.equal(fs.realpathSync.native(setup),setup);
  a.equal(sha(setup),fs.readFileSync(setup+'.sha256','utf8').split(/\s+/)[0]);
  const m=JSON.parse(fs.readFileSync(path.join(dir,'update-manifest.json')));
  const hash=f=>m.entries.find(e=>e.path===f).sha256;
  return {setup,hash,assets:m.entries.filter(x=>x.path.startsWith('hub/')).map(x=>[x.path,x.sha256]).sort()};
}
const [prev,next]=process.argv.slice(2,4).map(build);
const uiOnly=process.argv[4]==='--ui-only',serverOnly=process.argv[4]==='--server-only';
const runtime='runtime/hub-server.exe';
const changed=serverOnly?runtime:['hub/i18n/en.json','hub/public/wiki-blocks.css','hub/public/app.js','hub/public/plugin-host.js','hub/public/schedules.css']
  .find(p=>prev.hash(p)!==next.hash(p));
a.ok(changed,'expected at least one changed UI asset');
if(serverOnly){
  a.deepEqual(prev.assets,next.assets,'unexpected Hub asset change');
  a.notEqual(prev.hash('integrity.json'),next.hash('integrity.json'));
}
if(uiOnly){
  a.equal(prev.hash(runtime),next.hash(runtime));
  a.notEqual(prev.hash('integrity.json'),next.hash('integrity.json'));
}else a.notEqual(prev.hash(runtime),next.hash(runtime));
const qa=path.resolve('dist/qa');
a.equal(fs.realpathSync.native(qa),qa);
const tmp=fs.mkdtempDisposableSync(path.join(qa,'round-')),dest=path.join(tmp.path,'검사 설치');
const run=(exe,args)=>require('node:child_process').spawnSync(exe,args,{
  windowsHide:true,windowsVerbatimArguments:true,stdio:'ignore',cwd:tmp.path,
  env:{...process.env,TEMP:tmp.path,TMP:tmp.path}
}).status;
const local=f=>path.join(dest,f);
const install=b=>run(b.setup,['/S','/D='+dest]);
const files=new Map();
function verify(b){
  for(const f of [runtime,changed,'integrity.json','hub/public/index.html','agent-cli-hub.exe']){
    a.equal(sha(local(f)),b.hash(f),f);
  }
  a.equal(run(local('agent-cli-hub.exe'),['--verify-package']),0);
  for(const [p,s] of files)a.equal(sha(local(p)),s,p);
}
try{
  a.equal(install(prev),0);
  function save(f,v){
    fs.mkdirSync(path.dirname(local(f)),{recursive:true});
    fs.writeFileSync(local(f),JSON.stringify(v));files.set(f,sha(local(f)));
  }
  save('hub/config.json',{theme:'neural',resumeFavorites:false});
  if(serverOnly)save('hub/data/local-llm-settings.json',{windowsAclSandbox:true});
  const id='chat-'+uuid(),sessionId=uuid(),ts=Date.now();
  save('hub/session-groups.json',{version:1,groups:[{id:'dev',name:'업데이트 검증'}],
    assignments:{['sid:'+id]:'dev',['sid:'+sessionId]:'dev'}});
  save('hub/data/structured-chat/'+id+'.json',{id,cwd:tmp.path,agent:'local',group:'dev',
    title:'보존 확인',account:'qa',serverId:'default',status:'done',updatedAt:ts,messages:[
      {id:uuid(),ts:ts-1,role:'user',text:'보존 확인'},
      {id:uuid(),ts,role:'assistant',model:'qa',text:'확인했습니다.'}
    ]});
  save('hub/data/native-term-events.json',{events:[
    {id:'1-'+ts+'-1',sessionId,seq:1,at:ts,kind:'selection',text:'1번 선택'}
  ]});
  save('hub/data/projects.json',{projects:[{id:'test',tasks:[]}]});
  save('hub/data/schedules.json',{schedules:[{id:'draft',state:'paused'}]});
  verify(prev);
  const fd=fs.openSync(local(changed),'r');
  try{a.equal(install(next),13,'preflight on '+changed)}finally{fs.closeSync(fd)}
  verify(prev);
  for(const step of [next,prev,next]){
    a.equal(install(step),0,'unlocked '+(step===next?'update':'revert'));
    verify(step);
  }
  console.log('PASS changed file lock, update, revert, update, preserved user files',files.size);
}finally{tmp.remove()}
