'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const brief=require('../hud-brief');
const data={terms:[],attention:[],activeApiChats:[]};
const open={exited:null,status:'idle'};

test('aggregate seconds cover all timed waits without exposing individual starts',()=>{
  const now=Date.now();
  const terms=[2,4,7,19,null,7].map((m,i)=>({...open,id:i+1,
    ...(i===5?{needsInput:true}:{responseKind:'approval'}),
    attentionSince:m===null?undefined:now-m*60000-21000}));
  const d=brief({...data,terms},now);
  assert.deepEqual(d.waitStats,{
    approval:{known:4,shortest:141,longest:1161,median:351,mean:501},
    input:{known:1,shortest:441,longest:441,median:441,mean:441},
    all:{known:5,shortest:141,longest:1161,median:441,mean:489}
  });
  assert.equal(d.approvalCount,5);
  assert.equal(d.items.wait.length,4);
  assert.doesNotMatch(JSON.stringify(d),/attentionSince|elapsed|pastMinute/);
  assert.equal(brief(data,now).waitStats,undefined);
  const small=[10,2010,60970].map(ms=>({...open,needsInput:true,attentionSince:now-ms}));
  assert.deepEqual(brief({...data,terms:small},now).waitStats.all,{known:3,shortest:0,longest:60,median:2,mean:20});
});

test('one status per active terminal, approvals first, no private content',()=>{
  const d=brief({...data,terms:[
    {...open,id:3,status:'busy',needsInput:true,responseKind:'approval',attentionSince:60000,
      sessionId:'private',cwd:'private',customTitle:'private',stallReason:{label:'private'}},
    {...open,id:4,responseKind:'selection'},
    {...open,directBusy:true,unreadDone:true},
    {...open,unreadDone:true},
    {...open,exited:0,needsInput:true}, {...open,internalSession:true,status:'busy'},
    {...open,projectMerge:true,status:'busy'}, {...open,startupBlock:'hooks-running'},
    {...open,queuedChatState:'uncertain'}
  ]},180000);
  assert.deepEqual(d.counts,{wait:3,reply:1,review:0,busy:1});
  assert.deepEqual(d.items.wait[0],{label:'승인 필요',term:'3',minutes:2});
  assert.doesNotMatch(JSON.stringify(d),/private|sessionId|cwd|title/i);
});

test('no duplicate API waiting result, no idle sessions, bounded preview',()=>{
  const d=brief({...data,terms:Array.from({length:19},()=>({...open,status:'busy'})),
    attention:[{kind:'structured',id:'internal-id'},{kind:'schedules',title:'payload'},{kind:'__proto__'}],
    activeApiChats:[{sessionId:'internal-id',status:'waiting'},{status:'working'},
      {status:'waiting',sessionId:'q'},{status:'done'},{internalSession:true,status:'working'}]});
  assert.deepEqual(d.counts,{wait:2,reply:0,review:2,busy:20});
  assert.equal(d.items.busy.length,4);
  assert.equal(d.items.review[0].label,'예약 확인');
  assert.equal(d.items.review[1].label,'알림 확인');
  assert.doesNotMatch(JSON.stringify(d),/internal-id|payload/);
});

test('waiting for a reply, a structured question and an unread answer are distinct',()=>{
  const terms=[{...open,unreadDone:true},...Array.from({length:4},()=>({...open,needsInput:true}))];
  const result=brief({terms,attention:[{kind:'structured',id:'q'},{kind:'structured',id:'q'}],
    activeApiChats:['q','a','b'].map(sessionId=>({sessionId,status:'waiting'}))});
  assert.deepEqual([result.counts.reply,result.questionCount,result.answerCount],[1,1,2]);
  assert.equal(result.counts.wait,7);
  assert.ok(result.items.wait.every(r=>r.label==='입력 필요'));
});

test('count approvals before limiting the preview, excluding inactive or superseded requests',()=>{
  const approval={...open,responseKind:'approval',customTitle:'private'};
  const terms=Array.from({length:5},()=>({...open,needsInput:true,attentionSince:60000}));
  terms.push(approval,approval,{...approval,exited:0},{...approval,internalSession:true},
    {...approval,queuedChatState:'uncertain'});
  const result=brief({...data,terms},180000);
  assert.equal(result.counts.wait,8);
  assert.equal(result.approvalCount,2);
  assert.equal(result.items.wait.length,4);
  assert.ok(result.items.wait.every(row=>row.label==='입력 필요'));
  assert.doesNotMatch(JSON.stringify(result),/private/);
  assert.equal(brief(data).approvalCount,0);
});

test('separate selection, sign-in and input totals include rows outside the preview',()=>{
  const terms=Array.from({length:4},()=>({...open,responseKind:'approval',attentionSince:60000}));
  terms.push({...open,responseKind:'selection',needsInput:true},
    {...open,startupBlock:'login',needsInput:true},{...open,startupBlock:'login'},
    {...open,needsInput:true},{...open,needsInput:true},{...open,needsInput:true},
    {...open,needsInput:true,internalSession:true},{...open,needsInput:true,exited:0},
    {...open,responseKind:'selection',queuedChatState:'not-sent'});
  const d=brief({...data,terms},180000);
  assert.deepEqual(d.counts,{wait:11,reply:0,review:0,busy:0});
  assert.deepEqual([d.approvalCount,d.selectionCount,d.loginCount,d.inputCount],[4,1,2,3]);
  assert.deepEqual(d.items.wait.map(r=>r.label),Array(4).fill('승인 필요'));
  const empty=brief(data);
  assert.deepEqual([empty.selectionCount,empty.loginCount,empty.inputCount],[0,0,0]);
});

test('wait times retain public durations beyond the preview, never the task or invalid clock values',()=>{
  const terms=Array.from({length:4},()=>({...open,needsInput:true,attentionSince:60000}));
  const login={...open,startupBlock:'login',customTitle:'private'};
  for(const at of [5,8,100,101,0,'invalid'])terms.push({...login,attentionSince:at*60000});
  terms.push({...login,attentionSince:'60000'},{...open,responseKind:'approval',attentionSince:6000000});
  const result=brief({...data,terms},6000000);
  assert.equal(result.loginCount,7);
  assert.equal(result.items.wait.length,4);
  assert.ok(result.items.wait.every(r=>r.label==='입력 필요'));
  assert.deepEqual(result.waitTimes,{input:{known:4,longest:99},login:{known:3,longest:95},approval:{known:1,longest:0}});
  assert.doesNotMatch(JSON.stringify(result),/private|attentionSince/);
});

test('count delivery, startup and status checks by primary reason before trimming',()=>{
  const terms=Array.from({length:4},()=>({...open,responseKind:'selection',attentionSince:60000}));
  terms.push({...open,responseKind:'approval',queuedChatState:'not-sent',attentionSince:180000},
    {...open,queuedChatState:'uncertain',needsInput:true},{...open,startupBlock:'pending',attentionSince:240000},
    {...open,startupBlock:'login'},{...open,startupBlock:'hooks-running'},
    {...open,stallReason:{label:'private'},attentionSince:300000},
    {...open,stallReason:{label:'private',code:'aborted'}},
    {...open,stallReason:{label:'private',code:'test_fail'}});
  const d=brief({...data,terms},360000);
  assert.equal(d.counts.wait,9);
  assert.deepEqual([d.deliveryCount,d.startupCount,d.statusCount,d.loginCount],[2,1,1,1]);
  assert.deepEqual(d.items.wait.map(r=>r.label),Array(4).fill('선택 필요'));
  assert.deepEqual(d.waitTimes.delivery,{known:1,longest:3});
  assert.deepEqual(d.waitTimes.startup,{known:1,longest:2});
  assert.deepEqual(d.waitTimes.status,{known:1,longest:1});
  assert.doesNotMatch(JSON.stringify(d),/private|stallReason|queuedChatState|startupBlock/);
});

test('HUD retries only transient primary reads and keeps optional progress bounded',async()=>{
  const live={...data,terms:[{...open,id:21,status:'busy'}]};
  const history={local:true,rows:[]};
  for(const problem of [{status:503},{status:502},{status:504},{cause:{code:'ECONNRESET'}},{name:'TimeoutError'}]){
    const calls={},signals=new Set();
    const d=await brief.readLocal(async (path,signal)=>{
      assert.ok(signal instanceof AbortSignal);
      assert.ok(!signals.has(signal));
      signals.add(signal);
      calls[path]=(calls[path]||0)+1;
      if(calls[path]===1)throw Object.assign(Error('fixture'),problem);
      if(path==='/api/overview')return live;
      if(path==='/api/work-summary')return history;
      throw Error('unexpected lookup');
    });
    assert.deepEqual(calls,{'/api/work-summary':2,'/api/overview':2,'/api/chat-progress?termId=21':1});
    assert.equal(d.days.today.total,0);
    assert.deepEqual(d.items.busy,[{label:'진행 중',term:'21'}]);
  }
});

test('permanent failures never turn into a fresh empty queue or retry loop',async()=>{
  for(const status of [401,403,404,429,500,503]){
    const calls={};
    await assert.rejects(brief.readLocal(async path=>{
      calls[path]=(calls[path]||0)+1;
      throw Object.assign(Error('fixture'),{status});
    }),{status});
    const limit=status===503?2:1;
    assert.deepEqual(calls,{'/api/work-summary':limit,'/api/overview':limit});
  }
  const paths=[];
  await assert.rejects(brief.readLocal(async p=>{paths.push(p);return {}}),/snapshot unavailable/);
  assert.deepEqual(paths.sort(),['/api/overview','/api/work-summary']);
});

test('an unavailable overview keeps only valid local days and never reports zero live jobs',async()=>{
  const live={...data,terms:[{exited:null,status:'busy'}]};
  const history={local:true,rows:[{at:Date.now(),state:'ok',title:'private'}]};
  for(const overview of [null,{}, {...live,terms:[null]}]){
    const data=await brief.read(async path=>{
      if(path==='/api/work-summary')return history;
      if(!overview)throw Error('private');
      return overview;
    });
    assert.equal(data.liveUnavailable,true);
    assert.deepEqual(data.counts,{});
    assert.deepEqual(data.items,{});
    assert.equal(data.days.today.ok,1);
    assert.doesNotMatch(JSON.stringify(data),/private|sessionId|title/);
  }
  for(const bad of [null,{...history,local:false},{...history,rows:null}]){
    await assert.rejects(brief.read(async p=>p==='/api/overview'?{}:bad));
  }
});

test('missing or failed snapshot cannot become an empty success',()=>{
  assert.throws(()=>brief({error:'offline'}));
  assert.throws(()=>brief({terms:[]}));
  assert.ok(Object.values(brief(data).counts).every(n=>n===0));
});

test('public wait histogram preserves exact minute boundaries, zero and hidden rows without identifiers',()=>{
  const now=1200000000;
  const terms=[1200001,600123,600000,500123,300098,123456,0,null].map((age,i)=>({
    id:i+1,exited:null,...(i<3?{responseKind:'approval'}:{needsInput:true}),attentionSince:age==null?null:now-age}));
  const d=brief({...data,terms},now);
  assert.equal(d.items.wait.length,4);
  assert.deepEqual(d.waitBuckets.approval,[{minutes:20,count:1,over:1},{minutes:10,count:2,over:1}]);
  assert.equal(d.waitBuckets.input.length,4);
  assert.deepEqual(d.waitBuckets.input.at(-1),{minutes:0,count:1,over:0});
  assert.doesNotMatch(JSON.stringify(d.waitBuckets),/started|id|term|since/i);
  assert.doesNotMatch(JSON.stringify(d),/pastMinute|attentionSince/);
  const many=Array.from({length:200},(_,i)=>({...open,needsInput:true,attentionSince:now-i*60000}));
  const full=brief({...data,terms:many},now);
  assert.equal(full.waitBuckets.input.length,64);
  assert.equal(full.waitBuckets.input[0].minutes,199);
  assert.deepEqual(full.waitTimes.input,{known:200,longest:199});
});

test('large briefs fit the Studio 8192-byte pipe including dates, UTF-8 and newline',async()=>{
  const kinds=[{responseKind:'approval'},{needsInput:true},{responseKind:'selection'},
    {startupBlock:'login'},{startupBlock:'other'},{queuedChatState:'uncertain'},{stallReason:{code:'check',label:'private'}}];
  const at=Date.now();
  for(const [n,groups] of [[20,7],[224,7],[448,7],[200,1],[905,7],[9000,7]]){
    const terms=Array.from({length:n},(_,i)=>({...open,id:100000000000+i,...kinds[i%groups],
      attentionSince:at-(i+1)*60000-2000,sessionId:'private'}));
    terms.push(...Array.from({length:4},(_,i)=>({...open,id:i+1,status:'busy'})));
    const result=await brief.read(async p=>{
      if(p==='/api/overview')return {...data,terms};
      if(p==='/api/work-summary')return {local:true,rows:[{at,state:'ok'}]};
      return {enabled:true,currentId:'x',recent:[{requestId:'x',status:'running',percent:85,startedAt:at-60000}]};
    });
    const json=JSON.stringify(result);
    assert.ok(Buffer.byteLength(json+'\r\n')<=8192,'Studio buffer overflow at '+n);
    assert.doesNotMatch(json,/private|requestId|attentionSince|sessionId/);
    assert.equal(result.days.today.ok,1);
    assert.equal(result.counts.wait,n);
    assert.equal(result.items.wait.length,4);
    assert.equal(result.items.busy[3].percent,85);
    assert.equal(Object.values(result.waitTimes).reduce((a,x)=>a+x.known,0),n);
    const rows=Object.values(result.waitBuckets||{}).flat().length;
    const packed=Object.values(result.waitTriples||{}).flat();
    assert.equal(packed.length%3,0);
    if(n===20)assert.equal(result.waitTriples,undefined);
    if(n<=448)assert.equal(rows+packed.length/3,n);
    if(n===200)assert.equal(result.waitBuckets.approval.length,64);
    if(n===905){
      // Every omitted minute is shorter than three hours in each category.
      let below=0;
      for(const [key,values] of Object.entries(result.waitTriples)){
        assert.ok(values.at(-3)<=180,key);
        below+=result.waitTimes[key].known;
        for(let i=0;i<values.length;i+=3)if(values[i]>=180)below-=values[i+1];
      }
      assert.equal(below,179);
    }
    assert.ok(rows+packed.length/3>=Math.min(n,64*groups));
  }
});

test('SMART waiting times are current, de-duplicated and bounded before trimming',async()=>{
  const at=Date.now(),seen=[];
  const ids=Array.from({length:6},(_,i)=>'sample-'+i);
  const activeApiChats=[...ids,'ask','hidden','invalid?x'].map(sessionId=>({
    sessionId,status:'waiting',mtime:at-86400000,internalSession:sessionId==='hidden'}));
  const attention=['ask','ask','hidden'].map(id=>({kind:'structured',id}));
  const result=await brief.read(async path=>{
    if(path==='/api/overview')return {...data,attention,activeApiChats};
    if(path==='/api/work-summary')return null;
    const id=path.split('sessionId=')[1];
    seen.push(id);
    if(id==='sample-2')throw Error('offline');
    const mins=id==='ask'?7:id==='sample-0'?11:0;
    const row={requestId:'now',channel:'structured',status:mins===11?'approval':'waiting',
      startedAt:at-1200000,waitingSince:at-mins*60000,message:'private'};
    return {available:true,enabled:true,key:id,currentId:'now',recent:[
      {...row,requestId:'old',waitingSince:at-1200000},row]};
  });
  assert.deepEqual(seen.sort(),['ask',...ids.slice(0,4)]);
  assert.deepEqual([result.questionCount,result.answerCount,result.counts.wait],[1,7,8]);
  assert.deepEqual(result.waitTimes,{question:{known:1,longest:7},answer:{known:3,longest:11}});
  assert.deepEqual(result.items.wait.map(r=>r.minutes),[11,7,0,0]);
  assert.doesNotMatch(JSON.stringify(result),/sample-|hidden|private|requestId|waitingSince|sessionId/);
});

test('unused SMART slots recover long waits without spending more than eight reads',async()=>{
  for (const [q,a,expected] of [[6,0,[6,0]],[0,9,[0,8]],[5,5,[4,4]],[1,10,[1,7]],[12,3,[5,3]]]) {
    const at=Date.now(),read=[0,0],inFlight=[0,0],peak=[0,0];
    const attention=Array.from({length:q},(_,i)=>({kind:'structured',id:'q'+i}));
    const activeApiChats=Array.from({length:a},(_,i)=>({status:'waiting',sessionId:'a'+i}));
    const d=await brief.read(async path=>{
      if(path==='/api/overview')return {terms:[],attention,activeApiChats};
      if(path==='/api/work-summary')return null;
      const key=path.split('sessionId=')[1],i=+key.slice(1),k=key[0]==='q'?0:1;
      read[k]++;
      peak[k]=Math.max(peak[k],++inFlight[k]);
      await Promise.resolve();
      inFlight[k]--;
      return {available:true,key,enabled:i>=4,currentId:'n',recent:[{
        requestId:'n',channel:'structured',status:'waiting',startedAt:at-3600000,
        waitingSince:at-(i===4?42:3)*60000}]};
    });
    assert.deepEqual(read,expected);
    assert.ok(peak.every(n=>n<=4));
    assert.equal(d.counts.wait,q+a);
    assert.equal(d.items.wait.length,4);
    for(const [k,name] of ['question','answer'].entries()){
      assert.equal(d.waitDisabled[name]||0,Math.min(4,expected[k]));
      assert.equal(d.waitTimes[name]?.known||0,Math.max(0,expected[k]-4));
      if(expected[k]>4)assert.equal(d.waitTimes[name].longest,42);
    }
    assert.doesNotMatch(JSON.stringify(d),/sessionId|requestId|waitingSince|"disabled"|"(q|a)\d+"/);
  }
});

test('only the matching accessible SMART view can mark a wait as disabled',async()=>{
  const activeApiChats=['good','wrong','unavailable','empty'].map(sessionId=>({sessionId,status:'waiting'}));
  const result=await brief.read(async path=>{
    if(path==='/api/overview')return {...data,activeApiChats};
    if(path==='/api/work-summary')return null;
    const id=path.split('sessionId=')[1];
    return {available:id!=='unavailable',key:id==='wrong'?'good':id,enabled:id==='empty'?undefined:false};
  });
  assert.deepEqual(result.waitDisabled,{answer:1});
  assert.deepEqual(result.waitTimes,{});
  assert.equal(result.answerCount,4);
});

test('never infer a wait start from modification time, another session or an invalid run',async()=>{
  const at=Date.now(),id='synthetic';
  const row={channel:'structured',requestId:'a',startedAt:at-600000,waitingSince:at-120000,status:'waiting'};
  for(const override of [{available:false},{enabled:false},{currentId:'b'},{key:'other'},{recent:[row,row]},
    ...[{waitingSince:null},{waitingSince:at+86400000},{waitingSince:at-700000},{endedAt:at},
      {channel:'terminal'},{status:'running'},{status:'approval'}].map(t=>({recent:[{...row,...t}]}))]){
    const d=await brief.read(async path=>path==='/api/overview'?
      {...data,attention:[{kind:'structured',id}],activeApiChats:[{sessionId:id,status:'done',mtime:at-600000}]}:
      {available:true,enabled:true,key:id,currentId:'a',recent:[row],...override});
    assert.deepEqual(d.items.wait,[{label:'답변할 질문'}]);
    assert.deepEqual(d.waitTimes,{});
  }
});

test('a reused terminal or ambiguous SMART response cannot replace an active task percentage',async()=>{
  const now=Date.now(),startedAt=now-120000;
  const term={...open,id:9,status:'busy',startedAt,sessionId:'synthetic-original'};
  const row={requestId:'synthetic-current',status:'running',percent:82,startedAt:now-60000};
  const report={available:true,key:term.sessionId,enabled:true,currentId:row.requestId,recent:[row]};
  for(const change of [null,{key:'synthetic-replacement'},{available:false},{enabled:'false'},
    {recent:[row,{...row,percent:6}]},{recent:[null]},{recent:[{...row,startedAt:now+60000}]},
    {currentId:null,recent:[{...row,requestId:null}]}]){
    let read;
    const result=await brief.read(async path=>{
      if(path==='/api/overview')return {...data,terms:[term]};
      if(path==='/api/work-summary')return {local:true,rows:[]};
      read=path;
      return {...report,...change};
    });
    assert.equal(read,'/api/chat-progress?termId=9&startedAt='+startedAt);
    assert.equal(result.counts.busy,1);
    assert.ok(result.days.today);
    const visible={label:'진행 중',term:'9'};
    if(!change)Object.assign(visible,{percent:82,startedAt:row.startedAt});
    assert.deepEqual(result.items.busy,[visible]);
    assert.doesNotMatch(JSON.stringify(result),/synthetic|sessionId|requestId/);
  }
});

test('only live SMART reports add a percentage, failures keep the snapshot usable',async()=>{
  const terms=[1,2,3,4].map(id=>({...open,id,status:'busy'}));
  const api=async p=>{
    if(p==='/api/overview')return {...data,terms};
    if(p.endsWith('4'))throw Error();
    const row={requestId:'now',startedAt:1700000000000,percent:43,message:'private',status:p.endsWith('3')?'done':'running'};
    return {enabled:!p.endsWith('2'),currentId:'now',recent:[{...row,requestId:'old',percent:98},row]};
  };
  const result=await brief.read(api);
  assert.deepEqual(result.items.busy.map(r=>r.percent),[43,undefined,undefined,undefined]);
  assert.deepEqual(result.items.busy.map(r=>r.startedAt),[1700000000000,undefined,undefined,undefined]);
  assert.doesNotMatch(JSON.stringify(result),/private|requestId/);
});
