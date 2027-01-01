'use strict';
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const state={calls:[]};
const fake=require('../../scripts/native-structured-fake.cjs')(state);
async function seed(dir){
  const cwd=path.join(dir,'work');
  fs.mkdirSync(cwd);
  fs.writeFileSync(cwd+'/note.md','first\nsecond\nthird\n');
  const url='http://127.0.0.1:'+fake.address().port+'/v1';
  fs.writeFileSync(dir+'/data/local-llm-servers.json',JSON.stringify([{
    id:'fixture',label:'test',url,protocol:'openai',models:['gpt-oss','demo']
  }]));
  return cwd;
}
async function test({open,server,post,data:cwd}){
  for(const width of [1280,390]){
    const result=await post('structured-chat',{action:'create',agent:'local',account:'gpt-oss',serverId:'fixture',group:'demo',cwd});
    a.equal(result.status,201);
    const {id}=await result.json();
    const chat=async()=>(await server.api('structured-chat?id='+id)).json();
    const p=await open(width);
    const selectChat=()=>p.evaluate(id=>select({kind:'structured',id}),id);
    await selectChat();
    const input=p.locator('textarea[aria-label="메시지"]');
    const send=async text=>{
      await input.fill(text);
      await p.locator('form .chat-send-btn').click();
    };
    state.calls.length=0;
    try{
      await require('./structured-unconfirmed.cjs')({id,p,selectChat,input,send});
      const view=await chat();
      a.equal(view.messages.length,2);
      a.equal(view.messages[1].tools.length,1);
      a.equal(view.messages[1].tools[0].outcome,'done');
      a.equal(state.calls.filter(c=>c.messages.at(-1).role==='tool').length,1);
      await send('hold');
      await p.getByText('처음🚀',{exact:true}).first().waitFor();
      await send('second');
      await p.waitForFunction(()=>!document.querySelector('textarea[aria-label="메시지"]').value);
      a.equal((await chat()).queue.length,1);
      state.release();
      await p.getByText('reply',{exact:true}).first().waitFor();
      a.equal(state.calls.length,4);
      await p.evaluate(()=>window.block=true);
      await send('truncated');
      const pending=p.locator('[data-structured-pending]');
      await pending.waitFor();
      for(let i=0;i<80&&(await chat()).status!=='failed';i++)await p.waitForTimeout(100);
      a.equal((await chat()).status,'failed');
      await p.evaluate(()=>window.block=false);
      await p.locator('[data-check-delivery]').click();
      await pending.waitFor({state:'hidden'});
      await p.getByText('이전 메시지 · 실패',{exact:true}).first().waitFor();
      await p.locator('.request-failure').getByRole('status').first().waitFor();
      a.equal(state.calls.length,5);
      console.log('PASS',width,'dropped send/queue, tool once, missing receipt, reload, failure');
    }finally{
      state.release?.();
      for(let i=0;i<60&&(await chat()).status==='working';i++)await p.waitForTimeout(100);
    }
  }
}
(async()=>{
  fake.listen(0,'127.0.0.1');await require('node:events').once(fake,'listening');
  try{await require('./phase-fixture.cjs')(seed,test)}
  finally{fake.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
