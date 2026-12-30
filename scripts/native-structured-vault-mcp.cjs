'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({post,route,root})=>{
  const file=path.join(root,'mcp','servers.json');
  const raw=()=>JSON.parse(fs.readFileSync(file));
  const save=(body,status)=>post('mcp',body,status);
  const conf={name:'mock',action:'save',command:'no-such-command',url:'',env:{API_KEY:'hide-value'},
    args:['--token','hide-arg','--limit','5'],targets:['local'],enabled:true,createOnly:true,keepEnv:[],sync:false};
  const {state}=await save(conf);
  a.doesNotMatch(JSON.stringify(state),/hide-/);
  a.equal(state.mcps[0].env.API_KEY,'••••••');
  await save({...conf,name:'MOCK'},409);
  await save({...conf,name:'constructor'},400);
  const update={...conf,createOnly:false,keepEnv:['API_KEY'],env:{SAFE:'hide-new'},args:state.mcps[0].args};
  await save({...update,keepEnv:['x']},409);
  await save({...update,env:{API_KEY:'changed'}},400);
  await save(update);
  a.deepEqual(raw().mock.env,{API_KEY:'hide-value',SAFE:'hide-new'});
  a.deepEqual(raw().mock.args,conf.args);
  await save({name:'mock',action:'targets',enabled:false,targets:['claude','local','unknown'],sync:false});
  a.deepEqual(raw().mock.targets,['claude','local']);
  a.equal(raw().mock.env.API_KEY,'hide-value');
  const http={action:'save',name:'http',command:'',url:'https://example.invalid/mcp?key=hide-query',
    headers:{Authorization:'hide-header'},keepHeaders:[],enabled:true,bearer_token:'hide-bearer',
    sessionIsolation:'shared-isolated',targets:['codex'],createOnly:true};
  await save({...http,url:'file:///etc'},400);
  const m=(await save(http)).state.mcps.find(x=>x.name==='http');
  a.ok(m.hasBearerToken);
  a.equal(m.transport,'http');
  const {bearer_token,...change}=http;
  await save({...change,url:m.url,headers:{},keepHeaders:['Authorization'],createOnly:false});
  a.equal(raw().http.url,http.url);
  a.equal(raw().http.bearer_token,bearer_token);
  a.equal(raw().http.headers.Authorization,'hide-header');
  a.doesNotMatch(JSON.stringify(await route()),/hide-/);
  await post('mcp/check',{name:'mock'},501);
  await save({action:'delete',name:'http'});
  a.ok(!raw().http);
};
