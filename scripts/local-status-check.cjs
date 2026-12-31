const assert=require('node:assert/strict');
module.exports=async page=>{
  await require('./local-notice-check.cjs')(page);
  const labels=await page.evaluate(()=>{
    const base={agent:'codex',id:'qa-status',sessionId:'qa-status',exited:null,lastActivityAt:Date.now(),lastInputAt:100};
    return [
      {lastActivityAt:1},{},{status:'busy',turnStoppedAt:110},{turnActive:true,turnAborted:true},
      {turnStoppedAt:99},{turnStoppedAt:102},{turnAborted:true,turnEndedAt:101},
      {turnEndedAt:100},{directOutcome:'failed'},{exited:0},{hibernation:true,exited:0},
      {responseKind:'approval',status:'busy'},{responseKind:'selection'},{needsInput:true},
      {turnStoppedAt:110,turnEndedAt:110,smartSubmission:{id:'new',at:120}}
    ].map(t=>termStatusLabel({...base,...t}));
  });

  assert.deepEqual(labels,['유휴','대기','실행 중','실행 중','대기','작업 중단','작업 중단','완료',
    '작업 실패','종료됨 (0)','절전 중','승인 필요','선택 필요','입력 대기','대기']);

  const signal=await page.evaluate(async()=>{
    const t={agent:'codex',id:'qa-status',sessionId:'qa',startedAt:10,exited:null,lastActivityAt:Date.now(),
      status:'unknown',turnStoppedAt:110,smartSubmission:{id:'qa',at:120}};
    const original=api;
    api=(path,opts)=>path.includes('termId=qa-status&')?Promise.resolve({
      enabled:true,currentId:'qa',recent:[{agent:'codex',channel:'terminal',
        requestId:'qa',status:'running',startedAt:120}]
    }):original(path,opts);
    try {terminalProgress.update([...state.terms,t]);} finally {api=original;}
    await Promise.resolve();
    const labels=[{}, {sessionId:'other'}, {agent:'claude'}, {lastInputAt:130},
      {turnStoppedAt:135}, {turnEndedAt:130}, {needsInput:true}].map(x=>termStatusLabel({...t,...x}));
    terminalProgress.update(state.terms);
    return labels;
  });


  assert.deepEqual(signal,['실행 중','대기','대기','확인 중','작업 중단','완료','입력 대기']);
  console.log('session status:',labels.length+signal.length,'ok');
  for (const width of [1280,390]){
    await page.setViewportSize({width,height:844});
    const result=await page.evaluate(()=>{
      const t={id:'fixture',sessionId:'fixture',agent:'codex',status:'unknown',exited:null,
        lastActivityAt:Date.now(),lastInputAt:100,observedTurn:'busy'};
      return [[{}, {observedTurn:'done'}, {observedTurn:'stopped'}, {observedTurn:'failed'},
        {needsInput:true},{turnStoppedAt:120},{status:'idle'}].map(x=>termStatusLabel({...t,...x})),
        document.documentElement.scrollWidth<=innerWidth+1,state.terms.filter(t=>t.observedTurn==='busy').length];
    });
    assert.deepEqual(result[0],['실행 중','완료','작업 중단','작업 실패','입력 대기','작업 중단','대기']);
    assert.ok(result[1]);
    console.log(width,'turn states OK, live busy',result[2]);
  }
  await page.setViewportSize({width:1280,height:844});
  if(process.env.HUB_CHECK_ACTIVE){
    await page.waitForFunction(id=>state.terms.some(t=>t.smartSubmission?.id===id&&
      termStatusLabel(t)==='실행 중'&&!interruptedTerm(t)),process.env.HUB_CHECK_ACTIVE,{timeout:10000});
    const tags=await page.evaluate(id=>{
      const t=state.terms.find(x=>x.smartSubmission?.id===id);
      const old=t.stallReason;
      try{
        t.stallReason={code:'aborted',label:'중단됨'};
        renderSide(false);
        const row=document.querySelector('#side [data-key="term:'+t.id+'"]');
        return [!!row?.querySelector('.srow-status.busy'),!!row?.textContent.includes('중단됨'),
          sameTermRequest(t,{...t,lastInputAt:Date.now()+1}),
          sameTermRequest(t,{...t,smartSubmission:{id:'next'}})];
      }finally{t.stallReason=old;renderSide(false)}
    },process.env.HUB_CHECK_ACTIVE);
    console.log('active sidebar',JSON.stringify(tags));
    assert.deepEqual(tags,[true,false,false,false]);
  }
};