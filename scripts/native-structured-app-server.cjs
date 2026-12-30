'use strict';
// Invoked exclusively by the private codex.cmd on this fixture's PATH.
const a=require('node:assert/strict'),rl=require('node:readline').createInterface({input:process.stdin});
const send=v=>process.stdout.write(JSON.stringify(v)+'\n');
const threadId='fake-thread',turnId='fake-turn';
const event=(method,p)=>send({method,params:{threadId,turnId,...p}});
const done=status=>event('turn/completed',{turn:{id:turnId,status}});
let model='';
rl.on('line',s=>{
  const {id,method,params:p,result}=JSON.parse(s);
  if(method==='initialize')return send({id,result:{}});
  if(method==='initialized')return;
  if(method==='thread/start'){
    model=p.model;
    if(model==='demo-stale')send({id:71,error:{message:'login required ignored old response'}});
    if(model==='demo-login')return send({id,error:{message:'login required private-text'}});
    if(!model)return send({id,error:{message:'fixture uses fallback'}});
    a.equal(p.approvalPolicy,'never');
    a.equal(p.sandbox,'read-only');
    a.equal(p.ephemeral,true);
    return send({id,result:{thread:{id:threadId}}});
  }
  if(method==='turn/start'){
    a.equal(p.threadId,threadId);
    a.equal(p.effort,'high');
    a.ok(p.input[0].text.includes('Direct fixture'));
    if(model==='demo-sequence'){
      send({id,result:{turn:{id:turnId}}});
      if(p.input[0].text.includes('next-user')){
        a.ok(p.input[0].text.includes('first-user')&&p.input[0].text.includes('answer-end'));
        event('item/completed',{item:{type:'agentMessage',text:'continued'}});
        return done('completed');
      }
      const items=[{type:'agentMessage',id:'a',text:'intro'},
        {type:'agentMessage',id:'b',text:'middle'},{type:'agentMessage',id:'c',text:'answer-end'}];
      event('item/agentMessage/delta',{delta:'in'});
      event('item/completed',{item:items[0]});
      event('item/completed',{item:items[0]});
      event('item/completed',{item:items[1]});
      return event('turn/completed',{turn:{id:turnId,status:'completed',items}});
    }
    if(model==='demo-drop')return send({id,error:{message:'synthetic submission error'}});
    send({id,result:{turn:{id:turnId}}});
    if(model==='demo-ask')return send({id:11,method:'item/tool/requestUserInput',params:{threadId,turnId,
      questions:[{id:'q',question:'Pick one',options:[{label:'One'}]},{id:'secret',isSecret:true,question:'hidden'}]}});
    if(model==='demo-quota'){
      event('error',{willRetry:false,error:{codexErrorInfo:'usageLimitExceeded',message:'hidden'}});
      return done('failed');
    }
    if(model==='demo-question'){
      event('item/completed',{item:{type:'agentMessage',id:'fixture-a',text:'prompt',
        questions:[{title:'Pick',options:['One','Two']},{title:'masked',secret:true}]}});
      return done('completed');
    }
    if(model==='demo-final'||model==='demo-stale'){
      event('item/completed',{item:{type:'agentMessage',text:'final only'}});
      return done('completed');
    }
    event('item/agentMessage/delta',{threadId:'foreign',delta:'wrong'});
    event('item/agentMessage/delta',{turnId:'wrong',delta:'wrong'});
    event('item/agentMessage/delta',{delta:'첫 답'});
    return send({id:9,method:'item/commandExecution/requestApproval',params:{threadId,turnId}});
  }
  if(id===11){
    a.deepEqual(result.answers.q.answers,['One']);
    a.deepEqual(result.answers.secret.answers,[]);
    event('item/agentMessage/delta',{delta:'confirmed'});
    return done('completed');
  }
  if(id===9){
    a.equal(result.decision,'cancel');
    if(model==='demo-hold')return;
    event('item/completed',{item:{type:'agentMessage'}});
    event('item/agentMessage/delta',{delta:'두 번째🚀'});
    return done('completed');
  }
  if(method==='turn/interrupt'){
    a.equal(p.turnId,turnId);
    a.equal(p.threadId,threadId);
    return done('interrupted');
  }
  a.fail('unexpected synthetic RPC');
});
