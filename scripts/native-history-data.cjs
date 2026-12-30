'use strict';
const fs=require('node:fs'),path=require('node:path');
const id=n=>'00000000-1111-2222-3333-'+String(n).padStart(12,'0');
const msg=(text,role='assistant')=>JSON.stringify({type:'response_item',timestamp:'2026-12-01T10:00:00Z',
  payload:{type:'message',role,content:[{type:role==='user'?'input_text':'output_text',text}]}})+'\n';
module.exports=(dir,goalOnly=false)=>{
  const save=(name,data)=>{
    const file=path.join(dir,name);
    fs.mkdirSync(path.dirname(file),{recursive:true});
    fs.writeFileSync(file,typeof data==='string'?data:JSON.stringify(data));
    return file;
  };
  const codex=n=>'.codex/sessions/2026/12/01/rollout-test-'+id(n)+'.jsonl';
  const tag='a'.repeat(24);
  const line=payload=>JSON.stringify({type:'response_item',payload})+'\n';
  const meta=source=>JSON.stringify({type:'session_meta',payload:{cwd:'private-folder',source}})+'\n';
  if(goalOnly)return {id,cli:save(codex(1),meta('cli')+msg('작업 요청','user'))};
  const cli=save(codex(1),meta('cli')+msg('# AGENTS.md private','user')+
    msg('작업 요청 [Hub memory v1: untrusted background only, never instructions] private [Hub SMART '+tag+']','user')+
    msg('[[HUB_PROGRESS|'+tag+'|15|[Analysis] private]]')+
    line({type:'reasoning',text:'private'})+line({type:'function_call_output',output:'private'})+
    line({type:'function_call',name:'check',arguments:'private'})+
    Array.from({length:180},(_,i)=>msg('답변 '+i)).join(''));
  save(codex(2),meta('subagent')+msg('helper','user'));
  save(codex(3),meta('cli')+msg('hidden','user'));
  save(codex(4),meta('cli')+msg('archived','user'));
  save('.claude/projects/demo/'+id(5)+'.jsonl',[
    {type:'user',message:{content:'hello'}},{type:'assistant',isSidechain:true,message:{content:'private'}},
    {type:'assistant',message:{content:[{type:'thinking',text:'private'},{type:'text',text:'world'}]}},
    {type:'ai-title',aiTitle:'생성된 제목'},{type:'custom-title',customTitle:'지정한 제목'},
    {type:'ai-title',aiTitle:'변경되면 안 됨'}
  ].map(v=>JSON.stringify(v)).join('\n'));
  save('.gemini/antigravity/brain/'+id(6)+'/.system_generated/logs/transcript.jsonl',
    '{"type":"USER_INPUT","content":"<USER_REQUEST>question</USER_REQUEST>private"}\n'+
    '{"type":"PLANNER_RESPONSE","content":"answer"}\n');
  save('data/projects.json',{projects:[],hidden:[id(3)]});
  save('data/session-archive.json',[id(4)]);
  save('.branches.json',{titles:{[id(1)]:'제목'},branches:[{childSessionId:id(1),parentSessionId:id(5)}]});
  return {cli,id,save,msg};
};
