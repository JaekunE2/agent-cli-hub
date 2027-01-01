'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({search,none,dir,data,link,id,add})=>{
  const sessionId=data.a;
  for(let i=0;i<5;i++){
    const reads=Array.from({length:3},()=>link('list'));
    const [result,...views]=await Promise.all([search({sessionId}),...reads]);
    a.equal(result.items[0]?.sources[0]?.id,id,'linked transcript should survive overlapping list requests');
    for(const view of views)a.equal(view.links[0].id,id);
  }
  const second={sessionId:data.b};
  const other=(await add(second)).id;
  a.notEqual(other,id);
  await none({...second,group:'team'});
  a.equal((await search({sessionId})).items[0].sources[0].id,id);
  a.equal((await search(second)).items[0].sources[0].id,other);
  a.equal((await link('list')).links.length,1);
  await link('remove',{...second,id:other});
  const file=path.join(dir,'data','projects.json');
  const projects=JSON.parse(fs.readFileSync(file,'utf8'));
  projects.projects.push({...projects.projects[0],id:'second'});
  fs.writeFileSync(file,JSON.stringify(projects));
  const scope={projectId:'second'};
  await none(scope);
  const third=(await add(scope)).id;
  await none();
  a.equal((await search({projectId:'demo'})).items[0].sources[0].id,id);
  await link('remove',{id:third},400);
  a.equal((await search(scope)).items[0].sources[0].id,third);
  await link('remove',{...scope,id:third});
  projects.projects.pop();
  fs.writeFileSync(file,JSON.stringify(projects));
  a.equal((await search()).items[0].sources[0].id,id);
  console.log('PASS 5 overlapping reads, independent sessions and two projects sharing a directory');
};
