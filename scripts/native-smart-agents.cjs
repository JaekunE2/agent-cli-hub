'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
module.exports=async({h,key,cwd,id})=>{
  const headers={'x-token':key,'content-type':'application/json'};
  for(const n of [5,6]){
    const sessionId=id(n),agy=n===6;
    const path=agy?cwd+'/.gemini/antigravity/brain/'+sessionId+'/.system_generated/logs/transcript.jsonl'
      :cwd+'/.claude/projects/demo/'+sessionId+'.jsonl';
    const write=(user,text,stop=false,extra={})=>{
      const ts=new Date().toISOString();
      const event=agy?{type:user?'USER_INPUT':'PLANNER_RESPONSE',created_at:ts,status:'DONE',
        content:user?'<USER_REQUEST>'+text+'</USER_REQUEST>':text,tool_calls:[]}:
        {type:user?'user':'assistant',timestamp:ts,message:{content:user?text:[{type:'text',text}],
          stop_reason:stop?'end_turn':'tool_use'}};
      fs.appendFileSync(path,'\n'+JSON.stringify({...event,...extra})+'\n');
    };
    const get=async()=> (await (await h.api('chat-progress?sessionId='+sessionId)).json()).recent;
    const a='a'.repeat(24),b='b'.repeat(24);
    const report=(tag,p)=>'[[HUB_PROGRESS|'+tag+'|'+p+'|[Build] 검사]]';
    const res=await h.api('chat-progress',{method:'POST',headers,body:JSON.stringify({sessionId,enabled:true})});
    assert.equal(res.status,200);
    assert.match(res.headers.get('cache-control'),/no-store/);
    const bad=await h.api('chat-progress',{method:'POST',headers,body:JSON.stringify({sessionId,enabled:1})});
    assert.equal(bad.status,400);
    assert.match((await h.api('chat-progress?sessionId='+sessionId)).headers.get('cache-control'),/no-store/);
    write(true,'진행 [Hub SMART '+a+']');
    write(false,report(a,35));
    const first=(await get())[0];
    assert.equal(first.percent,35);
    assert.equal(first.status,'running');
    write(false,report(a,35));
    if(!agy)write(false,report(a,53),true,{isSidechain:true});
    assert.equal((await get())[0].history.length,1);
    write(true,'다음 [Hub SMART '+b+']');
    write(false,report(a,90));
    write(false,report(b,56));
    const rows=await get();
    assert.deepEqual(rows.slice(0,2).map(r=>r.percent),[56,35]);
    write(false,report(b,100));
    const candidate=(await get())[0];
    assert.equal(candidate.percent,56);
    assert.equal(candidate.confirming,true);
    write(false,report(b,100)+'\n검증했습니다.',true);
    const last=(await get())[0];
    assert.equal(last.status,'done');
    assert.equal(last.percent,100);
    assert.ok(!last.confirming);
    if(agy){
      const c='c'.repeat(24);
      write(true,'저장 [Hub SMART '+c+']');
      write(false,report(c,86));
      write(false,report(c,100),false,{source:'MODEL',step_index:31,tool_calls:[{name:'finish',args:{reason:'저장 완료'}}]});
      write(false,'다른 작업',false,{type:'GENERIC',source:'MODEL',step_index:99});
      assert.equal((await get())[0].percent,86);
      write(false,'확인',false,{type:'GENERIC',source:'MODEL',step_index:32});
      const result=(await get())[0];
      assert.equal(result.status,'done');
      assert.equal(result.percent,100);
    }
    console.log('PASS',agy?'AGY':'Claude','SMART history, duplicate, stale ID and final answer');
  }
};
