'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),p=require('node:path'),cp=require('node:child_process');
const bin=p.resolve(process.argv[2]||'dist/native-target/local/hub-import.exe');
const root=fs.mkdtempSync(p.resolve('dist/test-supplement-')),src=p.join(root,'old'),dst=p.join(root,'new');
const read=f=>JSON.parse(fs.readFileSync(p.join(dst,f)));
function save(dir,f,v){
  const file=p.join(dir,f);
  fs.mkdirSync(p.dirname(file),{recursive:true});
  fs.writeFileSync(file,JSON.stringify(v));
}
function run(keys,apply=true){
  const r=cp.spawnSync(bin,['--supplement',keys,src],{cwd:dst,encoding:'utf8',input:apply?'APPLY\n':'CANCEL\n'});
  a.equal(r.status,0,r.stderr);
  a.doesNotMatch(r.stdout+r.stderr,/fixture-private|test@example|localhost/i);
  return JSON.parse(r.stdout);
}
try{
  const gpu='gpu-servers.json',ms='data/secrets/ms-calendar.json',cal='data/calendar.json';
  const token='data/google-profiles/test@example.test/colab-token.json';
  save(dst,'.token','fixture-private');
  save(dst,cal,{events:[{id:'original'}]});
  save(src,cal,{events:[{id:'new'}]});
  save(src,gpu,{servers:[{id:'gpu1',ssh:'localhost',password:'fixture-private'}]});
  save(src,ms,{url:'https://example.test/fixture-private'});
  save(src,token,{refresh_token:'fixture-private'});
  save(src,'data/schedules.json',{schemaVersion:1,seq:3,manualRequests:{},runs:[],
    schedules:[{id:'s',revision:1,target:{},trigger:{kind:'event'},state:'active',nextRunAt:null}]});
  const keys='gpu,calendar,schedules,teams,google';
  a.equal(run(keys,false).files,4);
  a(!fs.existsSync(p.join(dst,gpu)));
  a.equal(run(keys).files,4);
  a.equal(read(gpu).servers[0].password,undefined);
  a.equal(read(cal).events[0].id,'original');
  a.equal(read('data/schedules.json').schedules[0].state,'paused');
  a.equal(read(token).refresh_token,'fixture-private');
  a.equal(run(keys).files,0);
  fs.unlinkSync(p.join(dst,gpu));
  if(process.platform==='win32'){
    a.equal(run('gpu-private').files,1);
    const item=read(gpu).servers[0];
    a(item.passwordDpapi&&!item.password);
    fs.unlinkSync(p.join(dst,gpu));
  }
  save(src,gpu,{servers:[{id:'bad',ssh:'-unsafe'}]});
  a.equal(run('gpu').files,0);
  console.log('PASS cancel, add-only, retry, private data, schedule pause and invalid host');
}finally{fs.rmSync(root,{recursive:true,force:true})}
