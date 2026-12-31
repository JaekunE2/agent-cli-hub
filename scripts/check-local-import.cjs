'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
const root=fs.mkdtempSync(path.resolve('dist/local-import-'));
const src=path.join(root,'source'),cwd=path.join(root,'destination');
const save=(name,v)=>fs.writeFileSync(path.join(src,name),JSON.stringify(v));
const read=name=>JSON.parse(fs.readFileSync(path.join(cwd,name)));
const run=()=>require('node:child_process').spawnSync(path.resolve('dist/native-target/debug/hub-import.exe'),
  ['--local',src],{cwd,windowsHide:true}).status;
async function test(){
  fs.mkdirSync(path.join(src,'data/group-wiki'),{recursive:true});
  fs.mkdirSync(cwd);
  const key='a'.repeat(32),index='session-groups.json',schedule='data/schedules.json';
  const group={id:'g1',name:'Example',wikiRef:key};
  save(index,{groups:[group,{id:'g2',name:'Other',note:'inline'}]});
  save('config.json',{resumeFavorites:true,mobileWeb:false,remoteUrls:['ignored']});
  save(schedule,{schemaVersion:1,seq:3,manualRequests:{},schedules:[
    {id:'s',revision:1,target:{},trigger:{kind:'event'},state:'active',nextRunAt:null}],
    runs:[{id:'r',scheduleId:'s',status:'queued',trigger:'manual',slotAt:'2026-01-01T00:00:00Z'}]});
  const file='data/group-wiki/'+key+'.json';
  save(file,{id:'g2'});
  a.equal(run(),1);
  save(file,{id:'g1',wiki:[{id:'page',parent:'page',body:'cycle'}]});
  a.equal(run(),1);
  a.deepEqual(fs.readdirSync(cwd),[]);
  save(file,{id:'g1',note:'linked',wiki:[{id:'page',body:'example'}]});
  a.equal(run(),0);
  a.equal(run(),2);
  a.deepEqual(read('config.json'),{resumeFavorites:false,mobileWeb:false});
  a.equal(read(index).groups[1].note,'inline');
  a.equal(read(index).groups[0].wiki[0].body,'example');
  a.equal(read(schedule).schedules[0].state,'paused');
  a.deepEqual(read(schedule).runs,[]);
  const token=require('node:crypto').randomUUID();
  fs.writeFileSync(path.join(cwd,'.token'),token);
  const host=await require('./native-server-fixture.cjs')(cwd,token,null,null,'side');
  try{
    a.equal((await (await host.api('session-groups/note?id=g1')).json()).note,'linked');
    const wiki=await (await host.api('session-groups/wiki?id=g1')).json();
    a.equal(wiki.pages.at(-1).body,'example');
    a.equal((await host.api('schedules')).status,200);
  }finally{await host.stop(true)}
  console.log('PASS local import, isolated Hub API, paused schedules and overwrite guards');
}
test().finally(()=>fs.rmSync(root,{recursive:true,force:true})).catch(e=>{console.error(e);process.exitCode=1});
