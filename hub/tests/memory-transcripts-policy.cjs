'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async ctx=>{
  const {dir,data,req,search,none,add,id,sourceKey,link,restart}=ctx;
  const {a:sessionId,b,other,body,transcript,query}=data;
  const stale=async key=>a.deepEqual(await search({sourceKey:key}),{unavailable:true});
  await require('./memory-transcripts-paths.cjs')(ctx);
  for(const headers of [{'x-real-ip':'203.0.113.8'},{'x-hub-relay-role':'viewer'},{'x-hub-relay-role':'owner'}]){
    await link('list',{},403,headers);
    await req('search',{query},403,headers);
  }
  a.equal((await req('auto')).enabled,false);
  a.equal((await req('list',{query})).notes.length,0);
  const shared=await ctx.post('shared-library',{action:'list'});
  a.equal(shared.status,200);
  a.ok(!(await shared.text()).includes(query));
  await none({projectId:'other'});
  await none({query:'syntheticPrivateValue'});
  for(const args of [{sessionId:''},{sessionId:'missing'},{cwd:other},{projectId:'other'},
    {consent:false},{consent:null},{consent:'true'}])await add(args,400);
  await link('remove',{id,sessionId:b},400);
  a.deepEqual((await link('list',{sessionId:b})).links,[]);
  await require('./memory-transcripts-concurrent.cjs')(ctx);
  await restart();
  a.equal((await search({sourceKey})).source.id,id);
  await link('remove',{id});
  await none();await stale(sourceKey);
  a.notEqual((await add()).id,id);
  await stale(sourceKey);
  for(const change of ['modify','delete']){
    const [old]=(await search()).items[0].sources;
    const {mtime}=fs.statSync(transcript);
    if(change==='modify'){
      fs.writeFileSync(transcript,body.replace('시작','종료'));
      fs.utimesSync(transcript,mtime,mtime);
    }else fs.unlinkSync(transcript);
    await stale(old.key);await none();
    fs.writeFileSync(transcript,body);
    fs.utimesSync(transcript,mtime,mtime);
    await none();
    a.notEqual((await add()).id,old.id);
    await stale(old.key);
  }
  const src=(await search()).items[0].sources[0];
  await req('auto',{sessionId,mode:'off'});
  await none();await stale(src.key);await add({},400);
  await req('auto',{sessionId,mode:'inherit'});
  await add();
  const current=(await search()).items[0].sources[0];
  const file=path.join(dir,'data','projects.json');
  const projects=JSON.parse(fs.readFileSync(file,'utf8'));
  projects.projects[0].archivedAt=Date.now();
  fs.writeFileSync(file,JSON.stringify(projects));
  await none();await stale(current.key);await add({},400);
  console.log('PASS isolated restart, invalid scope, revoked and stale source keys');
};
