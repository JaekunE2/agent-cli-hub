'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
module.exports=async({dir,api,wait,create,state})=>{
  const root=path.join(dir,'vault-chat'),name='fixture';
  fs.mkdirSync(root);
  const calls=[],server=await require('./native-structured-mcp-fake.cjs')(calls);
  const post=(k,b)=>api(b,200,{},{},'vault/'+k);
  const count=()=>calls.filter(c=>c.method==='tools/call').length;
  const url='http://127.0.0.1:'+server.address().port+'/mcp';
  const save=()=>post('mcp',{name,url,action:'save',targets:['local'],sync:false});
  const request=async()=>{
    const {id}=await api(create,201);
    await api({id,revision:0,action:'send',text:'tool:|list_mcp_tools|{"server":"fixture"}'},202);
    const chat=await wait(id,c=>c.status==='waiting'||c.status==='failed');
    return {id,chat};
  };
  try{
    await post('dir',{vaultDir:root});
    await save();
    a.equal((await request()).chat.status,'failed');
    a.equal(calls.length,0);
    const {proof}=(await post('mcp/preview',{preview:true,name})).preview;
    a.ok((await post('mcp/check',{name,confirmed:true,proof})).check.ok);
    for(const choice of ['deny','approve','stale']){
      const {id,chat}=await request();
      a.equal(chat.status,'waiting',chat.error);
      a.match(chat.prompt.title,/fixture \/ lookup/);
      a.equal(chat.prompt.suggestions[0].value,'거부');
      const b={id,action:'answer',promptId:chat.prompt.id,value:choice==='deny'?'거부':'이 호출 승인'};
      const n=count();
      try{
        a.ok(chat.prompt.localOnly&&chat.prompt.expiresAt>Date.now());
        a.deepEqual((await api(null,200,{id})).prompt,chat.prompt);
        const remote=await api(null,200,{id},{'x-real-ip':'192.0.2.1'});
        a.deepEqual(remote.prompt,{id:'local-review',title:'허브 PC에서 도구 요청을 확인해 주세요.',buttons:[]});
        await api(b,403,{},{'x-real-ip':'192.0.2.1'});
        await api({...b,value:'allow-once'},409);
        await api({...b,arguments:{key:'different'}},409);
        await api({...b,automatic:true},403);
        if(choice==='stale')await save();
        await api(b);
        await api(b,409);
      }catch(error){
        const active=await api(null,200,{id});
        if(active.prompt?.id===b.promptId)await api({...b,value:'거부'});
        await wait(id,c=>['done','failed'].includes(c.status));
        throw error;
      }
      const end=await wait(id,c=>c.status==='failed'||c.status==='done');
      a.equal(end.status,choice==='approve'?'done':'failed',end.error);
      a.equal(count(),n+Number(choice==='approve'));
      if(choice==='approve'){
        a.equal(state.calls.at(-1).messages.at(-1).content.includes('mock read result'),true);
        const call=calls.find(c=>c.method==='tools/call');
        a.equal(call.session,'fixture-server');
        a.deepEqual(call.params,{name:'lookup',arguments:{key:'fixture'}});
      }
    }
  }finally{server.close()}
};
