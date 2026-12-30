'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
if(require.main!==module){
  exports.setup=dir=>{
    fs.copyFileSync(__filename,path.join(dir,'acp.cjs'));
    for(const agent of ['agy','cursor-agent'])fs.writeFileSync(path.join(dir,agent+'.cmd'),
      '@echo off\r\n"'+process.execPath+'" "%~dp0acp.cjs" '+agent+' %*\r\n');
  };
  return;
}
a.match(path.basename(process.cwd()),/^hub-review-/);
a.match(path.basename(process.env.USERPROFILE),/^hub-structured-/);
a.equal(process.argv[3],'acp');
const sid='isolated';
const send=v=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',...v})+'\n');
const delta=(text,sessionId=sid)=>send({method:'session/update',params:{sessionId,update:{
  sessionUpdate:'agent_message_chunk',content:{type:'text',text}}}});
let plan=false,task,question;
require('node:readline').createInterface({input:process.stdin}).on('line',s=>{
  const {jsonrpc,id,method,params:p,result}=JSON.parse(s);
  a.equal(jsonrpc,'2.0');
  if(method==='initialize'){
    a.equal(p.protocolVersion,1);
    a.deepEqual(p.clientCapabilities,{});
    return send({id,result:{protocolVersion:1,agentCapabilities:{sessionCapabilities:{close:{}}}}});
  }
  if(method==='session/new'){
    a.deepEqual(p.mcpServers,[]);
    a.equal(path.resolve(p.cwd).toLowerCase(),process.cwd().toLowerCase());
    return send({id,result:{sessionId:sid,modes:{currentModeId:'agent',availableModes:[{id:'plan'}]}}});
  }
  if(id===22){
    a.equal(result.outcome.outcome,'cancelled');
    if(question.includes('changed-mode')){
      send({method:'session/update',params:{sessionId:sid,update:{sessionUpdate:'current_mode_update',currentModeId:'agent'}}});
      delta('blocked');
      return send({id:task,result:{stopReason:'end_turn'}});
    }
    if(question.includes('next-user')){
      a.ok(question.includes('first-user')&&question.includes('첫 답확인'));
      delta('continued');
      return send({id:task,result:{stopReason:'end_turn'}});
    }
    delta('무시','another');
    delta('첫 답');
    if(!question.includes('hold')){
      delta('확인');
      send({id:task,result:{stopReason:question.includes('broken')?'refusal':'end_turn'}});
    }
    return;
  }
  a.equal(p.sessionId,sid);
  if(method==='session/set_mode'){
    a.equal(p.modeId,'plan');plan=true;
    return send({id,result:{}});
  }
  if(method==='session/prompt'){
    a.ok(plan);
    question=p.prompt[0].text;
    a.ok(question.includes('acp fixture'));
    if(question.includes('no-login'))return send({id,error:{code:401,message:'sensitive fixture error'}});
    if(question.includes('quota'))return send({id,error:{code:429,message:'sensitive fixture error'}});
    task=id;
    return send({id:22,method:'session/request_permission',params:{sessionId:sid,options:[{optionId:'allow'}]}});
  }
  if(method==='session/cancel')return;
  a.equal(method,'session/close');
});
