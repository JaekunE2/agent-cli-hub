'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),{randomUUID}=require('node:crypto');
const rootId=randomUUID(),sid=randomUUID(),pid=randomUUID(),cid=randomUUID();
const source=dir=>dir+'/.claude/projects/test/'+sid+'.jsonl';
const file=(dir,id)=>dir+'/.codex/sessions/rollout-'+id+'.jsonl';
const codex=(id,cwd,extra={})=>[
  {type:'session_meta',payload:{id,cwd,source:'cli',...extra}},
  {type:'response_item',payload:{type:'message',role:'user',content:[{type:'input_text',text:'Hello'}]}},
  {type:'response_item',payload:{type:'message',role:'assistant',content:'answer'}}
].map(v=>JSON.stringify(v)).join('\n')+'\n';
async function cases({dir,h,key,post,sub}){
  const api=async(route,params,status=200)=>{
    const r=await h.api('transcript/'+route,{method:'POST',body:JSON.stringify(params),
      headers:{'x-token':key,'content-type':'application/json'}});
    const data=await r.json();
    a.equal(r.status,status,data.error||data.code||route);
    return data;
  };
  const show=async id=>(await h.api('transcript?id='+id)).json();
  const resumed=await post({kind:'codex',resume:rootId,cwd:sub,recoverMissingSource:true,recoverFollowUp:'fixture'});
  a.equal(resumed.sessionId,rootId);
  a.ok(!resumed.recovered);
  const code=await post({kind:'codex',resume:pid},409);
  a.equal(code.code,'CODEX_SOURCE_MISSING');
  a.equal(code.delivery,'not-sent');
  await require('./native-session-branches-save.cjs')({sid,cid,source,file,dir,api,show});
  await require('./native-session-branches-recover.cjs')({dir,sub,post,file,cid,pid});
  await require('./native-session-branches-fork.cjs')({sid,cid,source,file,dir,api,show,sub});
}
cases.seed=({dir,sub})=>{
  fs.copyFileSync(dir+'/claude.cmd',dir+'/codex.cmd');
  fs.mkdirSync(dir+'/.claude/projects/test',{recursive:true});
  fs.mkdirSync(dir+'/.codex/sessions',{recursive:true});
  const msg=(type,text)=>JSON.stringify({type,cwd:sub,sessionId:sid,message:{content:[{type:'text',text},{type:'image',url:'retain'}]}});
  fs.writeFileSync(source(dir),msg('user','Hello')+'\n'+msg('assistant','reply')+'\n'+msg('user','third')+'\n');
  fs.writeFileSync(file(dir,rootId),codex(rootId,sub,{history_mode:'paginated'}));
  fs.writeFileSync(file(dir,cid),codex(cid,sub));
  fs.writeFileSync(file(dir,pid),codex(pid,sub,{history_mode:'paginated',history_base:{thread_id:randomUUID()}}));
  fs.writeFileSync(dir+'/session-groups.json',JSON.stringify({groups:[{id:'grp_dbc1a789',name:'demo'}],
    assignments:{['sid:'+sid]:'grp_dbc1a789'},groupOrders:{}}));
};
require('./check-native-session-isolation.cjs')(cases);
