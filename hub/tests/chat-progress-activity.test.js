'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {SearchIndex}=require('../searchindex');
const {createChatProgress}=require('../chat-progress');
test('paged tools in the real SMART response belong only to their tagged prompt',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'smart-activity-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const id='12345678-1234-1234-1234-123456789abc';
 const file=path.join(dir,'rollout-x-'+id+'.jsonl'),index=new SearchIndex(dir,dir,[]);
 const term={id:'77',startedAt:100,meta:{sessionId:id}},key={termId:'77'};
 const p=createChatProgress({baseDir:dir,index,agentOf:()=>'codex',terms:new Map([['77',term]])});
 index.onChatProgress=p.change;
 p.view(key,true);
 function add(payload,type='response_item'){
  fs.appendFileSync(file,JSON.stringify({type,timestamp:new Date().toISOString(),payload})+'\n')
 }
 const user=()=>add({type:'message',role:'user',content:[{type:'input_text',text:p.prepare(term,'run','codex').text}]});
 const tool=i=>add({type:'function_call',name:'exec',arguments:'{}',call_id:'id'+i});
 const read=async()=>{await index.updateFile(file);const row=p.view(key).recent[0];return row.pageActivity?.tools};
 add({type:'task_started',turn_id:'t1'},'event_msg');
 user();
 for(let i=0;i<160;i++)tool(i);
 assert.equal(await read(),160);
 assert.equal(index.get(id).msgs.length,2,'chat still folds identical consecutive calls');
 assert.equal(p.view(key).recent[0].pageActivity.bins[0].count,160);
 tool(160);assert.equal(await read(),161);
 user();tool(161);assert.equal(await read(),1);
});
