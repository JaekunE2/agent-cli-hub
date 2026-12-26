'use strict';
const assert=require('node:assert/strict');
require('./sidechat-fixture.cjs')(async({p,feed,change,jobs,cancels})=>{
  const summary=await p.evaluate(()=>{
    const key='ach.directCalls.v1',cli=HUB_DIRECT_CLI;
    const result={id:'done',agent:'agy',status:'done',server:true,reply:'답변'};
    for(let i=0;i<40;i++){
      cli.addCall('s'+i,result);
      cli.setRemoteCalls('s'+i,[result],'rev');
    }
    cli.addCall('term:4',{...result,termId:'4'});
    cli.setRemoteCalls('session',[{...result,termId:'4'}],'rev',null,'4');
    const empty=Object.keys(JSON.parse(localStorage.getItem(key)||'{}')).length;
    cli.addCall('busy',{...result,id:'working',status:'running'});
    for(let i=0;i<30;i++)cli.addCall('busy',{...result,id:'d'+i});
    const set=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v){
      if(k===key)throw new DOMException('full','QuotaExceededError');
      return set.call(this,k,v);
    };
    window.otherTab=()=>set.call(localStorage,key,JSON.stringify({other:[result]}));
    window.recover=()=>{
      Storage.prototype.setItem=set;
      cli.addCall('next',{...result,id:'next'});
      const data=JSON.parse(localStorage.getItem(key));
      return [data.other[0].reply,data[state.terms.find(t=>t.id==='2').sessionId][0].reply];
    };
    return [empty,cli.listCalls('busy').some(c=>c.id==='working')];
  });
  assert.deepEqual(summary,[0,true]);
  const field=p.locator('[data-chat-prompt]:visible').first();
  await field.fill('@agy 저장 실패 테스트');
  const review=p.locator('[data-main-review]');
  await review.waitFor();
  if(await review.isChecked())await review.uncheck();
  await field.press('Enter');
  const body=feed.locator('[data-direct-body]').filter({hasText:'시작 side0'});
  await body.waitFor();
  await change('1');
  await p.evaluate(()=>otherTab());
  await change('2');
  await body.waitFor();
  jobs[0].finish('최종 답변');
  await feed.locator('.msg-direct-a').filter({hasText:'최종 답변'}).waitFor();
  assert.deepEqual(await p.evaluate(()=>recover()),['답변','최종 답변']);
  assert.equal(jobs.length,1);
  assert.deepEqual(cancels,[]);
  console.log('PASS full storage, cross-tab edits, recovery and active calls past history limit');
},390).catch(e=>{console.error(e);process.exitCode=1});
