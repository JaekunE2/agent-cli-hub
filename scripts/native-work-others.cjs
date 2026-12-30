'use strict';
const a=require('node:assert/strict');
module.exports=async({cwd,id,last,diff,add,get})=>{
  const path=cwd+'/.claude/projects/demo/'+id(5)+'.jsonl';
  const tool=(id,name,input)=>({type:'tool_use',id,name,input});
  const result=(id,bad,r)=>({type:'user',message:{content:[{type:'tool_result',tool_use_id:id,is_error:bad}]},toolUseResult:r});
  add(path,{type:'user',message:{content:'change'}},
    {type:'assistant',message:{content:[tool('edit','Edit',{file_path:'src/test.js'}),tool('test','Bash',{command:'npm test'})]}},
    result('edit',false,{filePath:'src/test.js',structuredPatch:[{oldStart:2,oldLines:1,newStart:2,newLines:1,lines:['-old','+new']}]}),
    result('test',true,{stdout:'not ok 1 - status\n  expected: true\n  actual: false\n  ...\nprivate output'}),
    {type:'assistant',message:{stop_reason:'end_turn',content:'검사 완료'}});
  const messages=(await get('transcript?id='+id(5))).messages;
  a.deepEqual(messages.map(m=>m.text),['hello','world','change','⚙ Edit\n⚙ Bash','검사 완료']);
  const r=messages.at(-1).workResult;
  a.deepEqual(r.checks[0].assertions.status,{expected:'true',actual:'false'});
  a.doesNotMatch(JSON.stringify(r),/private/);
  a.equal((await diff(5,r.id,'src/test.js')).patch,'@@ -2,1 +2,1 @@\n-old\n+new');
  const file=cwd+'/.gemini/antigravity/brain/'+id(6)+'/.system_generated/logs/transcript.jsonl';
  const row=(step_index,type,props)=>({step_index,type,source:'MODEL',status:'DONE',...props});
  const plan=(step,name,args)=>row(step,'PLANNER_RESPONSE',{tool_calls:[{name,args}]});
  const job='00000000-0000-4000-8000-000000000000/task-12';
  add(file,row(0,'USER_INPUT',{content:'change'}),plan(1,'edit_file',{Path:'ui.css',Target:'old',Replacement:'new'}),
    row(2,'GENERIC',{content:'Made 1 replacement in ui.css starting at line 5 (+1/-1 lines).'}),
    plan(3,'run_command',{CommandLine:'"node --test"'}),
    row(4,'GENERIC',{status:'RUNNING',content:'Task ID: '+job}),
    row(5,'SYSTEM_MESSAGE',{source:'SYSTEM',content:'Task id "'+job+'" finished.\nCommand exited with code 0.\n# pass 2'}),
    plan(6,'finish',{reason:'완료'}),row(7,'GENERIC',{content:'완료'}));
  const v=await last(6);
  a.equal(v.text,'완료');
  a.equal(v.workResult.checks[0].count,2);
  a.equal((await diff(6,v.workResult.id,'ui.css')).patch,'@@ -5,1 +5,1 @@\n-old\n+new');
};
