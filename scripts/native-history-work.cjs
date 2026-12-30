'use strict';
const fs=require('node:fs'),a=require('node:assert/strict');
module.exports=async({get,cli,cwd,id,msg,h,key})=>{
  const add=(p,...rows)=>fs.appendFileSync(p,'\n'+rows.map(v=>JSON.stringify(v)).join('\n')+'\n');
  const last=async n=>(await get('transcript?id='+id(n))).messages.at(-1);
  const diff=(n,result,path,code)=>get('transcript/work-diff?'+new URLSearchParams({id:id(n),result,file:path}),code);
  const codex=(type,v)=>({type:'event_msg',payload:{type,...v}});
  const call=(type,b)=>({type:'response_item',payload:{type,call_id:'run',...b}});
  const patch='@@ -1 +1 @@\n-before\n+after';
  const apply=(turn_id,success=true)=>codex('patch_apply_end',{turn_id,success,call_id:'p',changes:{'src/app.js':{unified_diff:patch}}});
  add(cli,codex('task_started',{turn_id:'t'}),apply('t',false),apply('other'),apply('t'),
    call('function_call',{name:'exec_command',arguments:JSON.stringify({cmd:'node --test check.js'})}),
    call('function_call_output',{output:'Process exited with code 0\nok 1 - saves\n# pass 2\n'+'private'.repeat(180)}),
    JSON.parse(msg('완료')));
  a.equal((await last(1)).workResult,undefined);
  add(cli,codex('task_complete',{turn_id:'t'}));
  const r=(await last(1)).workResult;
  a.deepEqual(r.files,[{path:'src/app.js',hasDiff:true,added:1,removed:1}]);
  a.equal(r.checks[0].count,2);
  a.deepEqual(r.checks[0].passedNames,['saves']);
  a.doesNotMatch(JSON.stringify(r),/private|after|check\.js/);
  a.deepEqual(await diff(1,r.id,'src/app.js'),{patch,partial:false});
  await diff(1,r.id,'../hidden',404);
  await diff(1,'0','src/app.js',404);
  await diff(5,r.id,'src/app.js',404);
  await require('./native-work-others.cjs')({cwd,id,last,diff,add,get});
  await require('./native-smart-work.cjs')({get,h,key,cli,id});
  console.log('PASS history changes, line counts, check results, lazy exact diff and session isolation');
};
