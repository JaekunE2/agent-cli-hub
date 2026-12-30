'use strict';
const fs=require('node:fs'),a=require('node:assert/strict'),{randomUUID}=require('node:crypto');
module.exports=async({dir,d,api,msg})=>{
  const root=dir+'/.claude/projects/test/'+d+'/subagents';
  fs.mkdirSync(root,{recursive:true});
  const log=(id,prompt,output,parent=d)=>{
    const row=(type,content)=>JSON.stringify({sessionId:parent,agentId:id,isSidechain:true,type,message:{role:type,content}})+'\n';
    fs.writeFileSync(root+'/agent-'+id+'.jsonl',row('user',prompt)+row('assistant',output));
  };
  const view=id=>api('session/subagent-detail?sessionId='+d+'&id='+id);
  log('worker1','job','confirmed');
  a.equal((await view('agent1')).lastMessage,'confirmed');
  log('worker1','job','wrong owner',randomUUID());
  a.equal((await view('agent1')).lastMessage,'completed worker');
  msg('assistant',[{type:'tool_use',id:'agent2',name:'Agent',input:{prompt:'new job'}}]);
  log('worker2','new job','unique');
  a.equal((await view('agent2')).lastMessage,'unique');
  log('worker3','new job','ambiguous');
  a.equal((await view('agent2')).lastMessage,'');
  msg('assistant',[{type:'tool_use',id:'agent3',name:'Agent',input:{prompt:'done'}}]);
  msg('user',[{type:'tool_result',tool_use_id:'agent3',content:'completed answer'}]);
  a.equal((await view('agent3')).status,'done');
  console.log('PASS Claude child log details, parent ownership and ambiguous prompt rejection');
};
