'use strict';
const fs=require('node:fs'),path=require('node:path'),a=require('node:assert/strict');
function seed(dir){
  const sessions=path.join(dir,'.codex','sessions');
  fs.mkdirSync(sessions,{recursive:true});
  const [main,other,ref,extra]=['Main','Second','Ref','Extra'].map(name=>{
    const cwd=path.join(dir,name);
    fs.mkdirSync(cwd);
    fs.writeFileSync(path.join(cwd,'notes.txt'),name);
    return cwd;
  });
  function log(cwd){
    const id=require('node:crypto').randomUUID();
    const lines=[{type:'session_meta',payload:{cwd,id}},
      {type:'response_item',timestamp:new Date().toISOString(),payload:{
        type:'message',role:'user',content:[{type:'input_text',text:'Fixture '+path.basename(cwd)}]}}];
    fs.writeFileSync(path.join(sessions,'rollout-'+id+'.jsonl'),lines.map(row=>JSON.stringify(row)).join('\n')+'\n');
    return id;
  }
  return {main,other,ref,extra,second:log(other),ids:[log(main),log(main)]};
}
require('./phase-fixture.cjs')(seed,async({open,post,server,data,dir})=>{
  const forwarded=async(route,method='GET')=>server.api(route,{method,
    headers:{'x-real-ip':'192.0.2.1','x-token':fs.readFileSync(dir+'/.token','utf8')}});
  for(const [i,cwd] of [data.main,data.ref].entries()){
    a.equal((await post('trusted-folders',{path:cwd,revision:i})).status,201);
  }
  for(const [i,width] of [1280,390].entries()){
    const id=data.ids[i],route='sessions/'+encodeURIComponent('session:codex:'+id)+'/folders';
    const get=async()=>{
      const res=await server.api(route);
      a.equal(res.status,200);return res.json();
    };
    const start=async setup=>{
      const page=await open(width,setup,width===390);
      await page.evaluate(async id=>{await refreshRecent();await select({kind:'recent',id},'chat',true)},id);
      const ui=await require('./workspace-parity-controls.cjs')(page,width);
      return {...ui,page,route,get,id,width,...data};
    };
    const ctx=await start();
    await require('./workspace-parity-folders.cjs')(ctx);
    await require('./workspace-parity-editor.cjs')(ctx);
    await require('./workspace-parity-send.cjs')(ctx);
    await ctx.page.close();
    await require('./workspace-parity-relay.cjs')(start,forwarded,route);
    await require('./workspace-parity-native.cjs')(start,data);
  }
}).catch(e=>{console.error(e.stack?.split('?')[0]);process.exitCode=1});
