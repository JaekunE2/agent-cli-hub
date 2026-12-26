'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const i18n=require('../i18n');

const source=fs.readFileSync(require.resolve('../public/android-test-ui.js'),'utf8');
function work(code){
  const text=code.slice(code.indexOf('function hudDayDifference('),code.indexOf('function hudDayPanel('));
  return vm.runInNewContext(text+'\n({hudWorkPeriod,hudDayDifferenceText})');
}
test('HUD work queries keep the same date, metric and task number after UI translation',()=>{
  const cases={
    허브어제첫번째작업진행률:'pastProgress', 어제다시조회해줘:'yesterday',
    어제실패한건몇개야:'yesterday', 어제산출물은몇개야:'yesterday',
    허브어제업무요약:'yesterday', 허브오늘업무요약:'today',
    오늘이랑어제성공건수차이알려줘:'diff.ok', 어제보다오늘실패몇건늘었어:'diff.issue',
    어제보다오늘산출물몇개늘었어:'diff.outputs', 어제보다오늘건너뜀몇건늘었어:'diff.skipped',
    어제진행률몇퍼센트였어:'pastProgress', 오늘이랑어제진행률비교해줘:'pastCompare',
    오늘일정요약해줘:undefined, 그럼어제는몇건이야:'yesterday', 허브오늘실행기록:'today'
  };
  for(const code of [source,i18n.translateJs(source)]){
    const {hudWorkPeriod:period}=work(code);
    for(const [q,expected] of Object.entries(cases))assert.equal(period(q,true),expected,q);
    [...'첫두세네'].forEach((word,i)=>{
      assert.equal(period('허브'+word+'번째작업진행률',false),'busy'+(i+1));
      assert.equal(period('허브'+word+'번째작업진행률비교해줘',false),'change'+(i+1));
    });
  }
});
test('HUD comparison keeps the full English label and handles partial days',()=>{
  const {hudDayDifferenceText:summary}=work(i18n.translateJs(source));
  const days={today:{total:1,ok:1},yesterday:{total:2,ok:2}};
  assert.match(summary(days,'ok'),/Yesterday 2.*Today 1.*1 fewer/);
  days.yesterday.partial=true;
  const partial=summary(days,'ok');
  assert.match(partial,/incomplete.*Successful runs/);
  assert.doesNotMatch(partial,/fewer|more|[가-힣]/);
});

test('wait follow-ups preserve the public Hub labels in an English UI',()=>{
  const translated=i18n.translateJs(source);
  const {hudWorkPeriod:period}=work(translated);
  assert.equal(period('지금응답대기중인작업이몇건이야',true),'wait');
  assert.equal(period('그럼몇분째야',true,'wait'),'waitTime');
  assert.equal(period('그럼몇분째야',true,'today'),undefined);
  assert.equal(period('허브어제대기시간알려줘',false),'pastProgress');
  const text=translated.slice(translated.indexOf('function hudWorkReason('),translated.indexOf('function hudProgressSnapshot('));
  const {hudWorkReason:reason,hudWaitTime,hudWaitCount}=vm.runInNewContext(text+'\n({hudWorkReason,hudWaitTime,hudWaitCount})');
  const time=(...args)=>hudWaitTime(...args).text;
  const row={label:'승인 필요',minutes:23};
  assert.equal(reason('wait',row),'Approval needed · 23 min waiting');
  assert.equal(reason('wait',{label:'internal'}),'Status details unavailable');
  assert.match(time(1,[row]),/Longest wait 23 min · Approval needed/);
  assert.match(time(2,[row,{label:'internal',minutes:27}]),/Longest known wait 23 min · Approval needed/);
  assert.equal(time(0,[]),'No tasks are waiting for a reply.');
  assert.match(time(1,[{}]),/Wait time is unavailable/);
  assert.match(time(1,[{...row,minutes:0}]),/under 1 min · Approval needed/);
  const count=(...args)=>hudWaitCount(...args).text;
  const approvals=(wait,rows,approvalCount)=>count('approvalCount',{counts:{wait},items:{wait:rows},approvalCount});
  assert.equal(period('허브승인이필요한작업은몇건이야',false),'approvalCount');
  assert.equal(period('대기중인작업승인해줘',true),undefined);
  assert.equal(approvals(1,[row]),'Waiting for approval 1.');
  assert.equal(approvals(7,[row,row,row,row],5),'Waiting for approval 5.');
  assert.match(approvals(7,[row,row,row,row]),/unavailable/);
  const data={counts:{wait:10},items:{wait:Array(4).fill({label:'입력 필요'})},
    approvalCount:1,selectionCount:2,loginCount:3,inputCount:4};
  assert.equal(period('허브선택이필요한작업은몇건이야',false),'selectionCount');
  assert.equal(period('그럼로그인은요',true,'selectionCount'),'loginCount');
  assert.equal(period('그럼입력도',true,'loginCount'),'inputCount');
  assert.equal(period('그럼사유는',true,'inputCount'),'waitReasons');
  assert.equal(period('어제보다오늘로그인대기가몇건더많아',true),'pastCompare');
  assert.equal(period('어제는',true,'loginCount'),'pastProgress');
  assert.equal(period('로그인은요',true,'today'),undefined);
  assert.equal(period('허브선택대기전부취소해줘',true),undefined);
  assert.equal(count('selectionCount',data),'Awaiting selection 2.');
  assert.equal(count('loginCount',data),'Waiting for sign-in 3.');
  assert.equal(count('inputCount',data),'Waiting for input 4.');
  assert.equal(period('허브에서내가승인해야할작업이몇건이야',false),'approvalCount');
  assert.equal(period('그럼몇분째야',true,'loginCount'),'loginTime');
  assert.equal(period('그럼선택은요',true,'loginTime'),'selectionTime');
  assert.match(count('loginTime',data),/Wait time is unavailable/);
  data.waitTimes={login:{known:2,longest:27},selection:{known:2,longest:0}};
  assert.match(count('loginTime',data),/Longest known wait 27 min · Waiting for sign-in 3/);
  assert.match(count('selectionTime',data),/Longest wait under 1 min · Awaiting selection 2/);
  assert.match(count('waitReasons',data),/Input required 4.*Approval needed 1.*Selection needed 2.*Sign-in required 3/);
  delete data.loginCount;
  assert.match(count('loginCount',data),/unavailable/);
  assert.match(count('waitReasons',data),/Reason unavailable 3/);
  assert.doesNotMatch(count('waitReasons',data),/[가-힣]/);
  assert.equal(hudWaitCount('loginCount',data).retry,true);
  assert.equal(hudWaitTime(1,[{}]).retry,true);
  assert.equal(period('허브전송확인이필요한작업은몇건이야',false),'deliveryCount');
  assert.equal(period('아니전송확인말고상태확인은',true,'deliveryCount'),'statusCount');
  assert.equal(period('그럼시작확인은',true,'statusTime'),'startupTime');
  assert.equal(period('그럼몇분째야',true,'deliveryCount'),'deliveryTime');
  assert.equal(period('그럼대기시간은',true,'questionCount'),'questionTime');
  assert.equal(period('그럼대기한지얼마나됐어',true,'questionCount'),'questionTime');
  assert.equal(period('그중에가장오래된건',true,'questionTime'),'questionTime');
  assert.equal(period('그럼전체대기시간은',true,'questionTime'),'waitTime');
  const groups=require('../hud-brief')({terms:[{exited:null,responseKind:'approval',attentionSince:60000},
    {exited:null,needsInput:true,attentionSince:59999},{exited:null,needsInput:true}],attention:[],activeApiChats:[]},660000);
  const threshold=period('허브10분이상기다린작업은몇건이야',false);
  assert.equal(threshold,'threshold.all.ge.10');
  assert.equal(count(threshold,groups),'Waiting 3. At least 10 min · 2 to 3. Wait time unknown 1.');
  assert.equal(count(period('그중10분넘은건',true,threshold),groups),'Waiting 3. Over 10 min · 1 to 2. Wait time unknown 1.');
  assert.equal(count(period('그중10분이하는',true,threshold),groups),'Waiting 3. At most 10 min · 1 to 2. Wait time unknown 1.');
  assert.equal(count(period('그중10분미만은',true,threshold),groups),'Waiting 3. Under 10 min · up to 1. Wait time unknown 1.');
  assert.equal(period('그럼한시간반이하는',true,'threshold.approval.lt.5'),'threshold.approval.le.90');
  assert.equal(period('그럼1.5시간이하는',true,'threshold.approval.lt.5'),'threshold.approval.le.90');
  assert.equal(count(period('그럼10.5분이하는',true,threshold),groups),'Please ask about wait times in whole minutes.');
  assert.equal(period('허브30분이상기다린질문이있어',false),'threshold.question.ge.30');
  assert.equal(period('허브질문대기1시간30분미만인건몇건이야',false),'threshold.question.lt.90');
  assert.equal(period('그럼시간확인이안된건몇건이야',true,'threshold.question.lt.90'),'unknown.question');
  assert.equal(period('그럼30분미만인질문에답변을보내줘',true,threshold),undefined);
  assert.equal(period('그럼10분이하인작업은취소해줘',true,threshold),undefined);
  assert.equal(period('그중에가장오래된건',true,'today'),undefined);
  assert.equal(period('그럼몇분째야',true,'answerCount'),'answerTime');
  assert.equal(period('허브답변대기시간은',false),'answerTime');
  assert.equal(period('허브승인대기몇건인지알려줘',false),'approvalCount');
  assert.equal(period('허브로그인대기몇건남아있어',false),'loginCount');
  assert.equal(period('어제는',true,'answerTime'),'pastProgress');
  const pair=period('허브선택이랑입력대기는각각몇건이야',false);
  assert.equal(pair,'pair.selection.input.Count');
  assert.equal(count(pair,data),'Awaiting selection 2. Waiting for input 4.');
  assert.equal(period('그럼각각몇분째야',true,pair),'pair.selection.input.Time');
  assert.equal(period('어제는',true,pair),'pastProgress');
  assert.equal(period('승인하고전송해줘',true,pair),undefined);
  assert.equal(period('어제전송확인이필요한게몇건이었어',true),'pastProgress');
  const checks={counts:{wait:3},items:{wait:['전송 확인','시작 확인','상태 확인'].map(label=>({label,minutes:7}))}};
  for(const [key,label] of Object.entries({delivery:'Check delivery',startup:'Check startup',status:'Confirm Status'})){
    assert.equal(count(key+'Count',checks),label+' 1.');
    assert.equal(count(key+'Time',checks),'Longest wait 7 min · '+label+' 1.');
  }
});

test('unknown waits, disabled SMART and long question queues stay scoped after translation',()=>{
  const d=require('../hud-brief')({terms:[],attention:Array.from({length:6},(_,i)=>({kind:'structured',id:'q'+i})),activeApiChats:[]});
  for(const [code,off,unknown] of [[source,/SMART가 꺼져/,/대기 시간 미확인 6건/],
    [i18n.translateJs(source),/SMART is off/,/Wait time unknown 6/]]){
    const {hudWorkPeriod:period}=work(code);
    const text=code.slice(code.indexOf('function hudWorkReason('),code.indexOf('function hudProgressSnapshot('));
    const count=vm.runInNewContext(text+'\nhudWaitCount');
    assert.equal(period('허브질문대기시간은',false),'questionTime');
    assert.equal(period('그럼질문은몇분째야',true,'answerTime'),'questionTime');
    const query=period('그중시간미확인은몇개야',true,'threshold.question.ge.30');
    assert.equal(query,'unknown.question');
    assert.equal(period('그럼확인못한건',true,'threshold.question.ge.30'),query);
    assert.equal(period('그중30분이상은',true,query),'threshold.question.ge.30');
    assert.equal(period('어제는',true,query),'pastProgress');
    assert.equal(period('그중확인못한건취소해줘',true,query),undefined);
    d.waitDisabled={question:6};
    for(const status of ['questionTime','threshold.question.ge.30','threshold.all.gt.1']){
      const result=count(status,d);
      assert.match(result.text,off);
      assert.ok(!result.retry);
    }
    assert.match(count(query,d).text,unknown);
    assert.match(count('unknown.all',d).text,unknown);
    d.waitDisabled={question:3};
    assert.equal(count('questionTime',d).retry,true);
    d.waitTimes={question:{known:7,longest:42}};
    assert.equal(count(query,d).retry,true);
    d.waitTimes={};
  }
});

test('Korean duration words are interpreted before stripping spacing in either locale',()=>{
  for(const code of [source,i18n.translateJs(source)]){
    const block=code.slice(code.indexOf('function hudDayDifference('),code.indexOf('function hudDayPanel('));
    const ask=vm.runInNewContext(block+'\nq=>hudWorkPeriod(hudWorkWords(q),true,"approvalTime")');
    assert.equal(ask('허브 대기 시간이 십 분 이상인 건 몇 개야?'),'threshold.all.ge.10');
    assert.equal(ask('허브 대기 시간 이십 분 이상인 건 몇 개야?'),'threshold.all.ge.20');
    assert.equal(ask('그럼 삼십 분 넘은 건 몇 건이야?'),'threshold.approval.gt.30');
    assert.equal(ask('그럼 한 시간 십오 분 이하는?'),'threshold.approval.le.75');
    assert.equal(ask('그럼 반 시간 미만은?'),'threshold.approval.lt.30');
    assert.equal(ask('그럼 열 두 시간 반 이상은?'),'threshold.approval.ge.750');
    assert.equal(ask('그럼 10분이 안 된 건?'),'threshold.approval.lt.10');
    assert.equal(ask('허브 대기 시간이 일 분 삼십 초 미만인 건 몇 개야?'),'threshold.all.lt.partial');
    assert.equal(ask('허브 대기 시간이 삼십 초를 넘은 건?'),'threshold.all.gt.partial');
    assert.equal(ask('허브대기시간이삼십분이상인건몇개야'),'threshold.all.ge.30');
    assert.equal(ask('그럼 120초를 넘지 않은 건?'),'threshold.approval.le.2');
    assert.equal(ask('허브 대기 시간이 서른다섯 분보다 짧은 건?'),'threshold.all.lt.35');
    assert.equal(ask('그중 하루 넘은 건 전부 승인해 줘'),undefined);
    assert.equal(ask('허브 대기 30초 뒤에 알려 줘'),undefined);
    assert.equal(ask('어제랑 비교하면?'),'pastCompare');
    assert.equal(ask('어떤 작업이 제일 오래 대기 중이야?'),'approvalTime');
    assert.equal(ask('그럼 십 분 넘은 건 승인해 줘'),undefined);
    assert.equal(ask('그럼 삼십 분 뒤에 다시 알려 줘'),undefined);
  }
});

test('statistics keep read-only follow-ups, separate counts from durations and localize time units',()=>{
  const now=Date.now();
  const terms=[2,4,7,19,null].map(m=>({exited:null,responseKind:'approval',attentionSince:m===null?undefined:now-m*60000}));
  for(const code of [source,i18n.translateJs(source)]){
    const block=code.slice(code.indexOf('function hudDayDifference('),code.indexOf('function hudDayPanel('))+'\n'+
      code.slice(code.indexOf('function hudWorkReason('),code.indexOf('function hudProgressSnapshot('));
    const {hudWorkPeriod,hudWorkWords,hudWaitCount}=vm.runInNewContext(block+'\n({hudWorkPeriod,hudWorkWords,hudWaitCount})');
    const base='threshold.approval.lt.10',data=require('../hud-brief')({terms,attention:[],activeApiChats:[]},now);
    const ask=(q,p=base+'.mean')=>hudWorkPeriod(hudWorkWords(q),true,p);
    for(const [q,kind,ko,en] of [
      ['허브 평균 대기 시간은?','known.all.mean','평균 대기 8분.','Average wait 8 min.'],
      ['허브 승인 대기 시간 중앙값은?','known.approval.median','대기 시간 중앙값 5분 30초.','Median wait 5 min 30 s.'],
      ['그럼 최소 몇 분이야?',base+'.shortest','최단 대기 2분.','Shortest wait 2 min.'],
      ['그럼 평균은?',base+'.mean','평균 대기 4분 20초.','Average wait 4 min 20 s.'],
      ['허브 대기 시간 평균이랑 최장 대기 시간은?','known.all.mean+longest','평균 대기 8분. 최장 대기 19분.','Average wait 8 min. Longest wait 19 min.'],
      ['그럼 최장과 최단은?',base+'.longest+shortest','최장 대기 7분. 최단 대기 2분.','Longest wait 7 min. Shortest wait 2 min.']
    ]){
      assert.equal(ask(q),kind);
      const reply=hudWaitCount(kind,data);
      assert(reply.text.includes(code===source?ko:en),reply.text);
      assert(reply.text.endsWith(code===source?'대기 시간 미확인 1건.':'Wait time unknown 1.'));
    }
    assert.equal(ask('허브 최장 대기 시간은 몇 분이야?'),'waitTime');
    assert.equal(ask('허브 대기 시간 평균과 표준편차도 알려줘'),'waitHelp');
    assert.equal(ask('그럼 선택은요?',base+'.longest+mean'),'threshold.selection.lt.10.longest+mean');
    assert.equal(ask('그럼 선택은요?'),'threshold.selection.lt.10.mean');
    assert.equal(ask('그중 입력은 몇 건이야?'),'threshold.input.lt.10');
    assert.equal(ask('그럼 최소 몇 건이야?'),base+'.min');
    assert.equal(ask('그럼 전체는?'),'known.all.mean');
    assert.equal(ask('그럼 어제는?'),'pastProgress');
    assert.equal(ask('허브 평균 대기 시간은?','unknown.approval'),'known.all.mean');
    assert.equal(ask('그럼 평균은?','unknown.approval'),'unknown.approval.mean');
    for(const q of ['허브 평균 매출은?','허브 대기 시간 평균을 보내 줘','그중 최단 작업 승인해 줘','허브 평균 대기 시간을 5분 뒤에 알려줘'])
      assert.equal(ask(q),undefined);
    delete data.waitStats;
    assert(hudWaitCount('known.approval.median',data).text.includes(code===source?'5분 30초':'5 min 30 s'));
    const mixed=require('../hud-brief')({terms:[
      {exited:null,responseKind:'approval',attentionSince:now-142000},
      {exited:null,needsInput:true,attentionSince:now-120000},
      {exited:null,responseKind:'selection',attentionSince:now-300000},
      {exited:null,startupBlock:'login',attentionSince:now-660000}
    ],attention:[],activeApiChats:[]},now);
    const stat=name=>hudWaitCount('threshold.all.lt.10.'+name,mixed).text;
    assert(stat('median').endsWith(code===source?'대기 시간 중앙값 2분 이상 3분 미만.':'Median wait at least 2 min and under 3 min.'));
    assert(stat('shortest').endsWith(code===source?'최단 대기 2분.':'Shortest wait 2 min.'));
  }
});

test('wait bounds, known times and longest keep the given interval after translation',()=>{
  const now=Date.now();
  const terms=[57,8,5,null].map(m=>({exited:null,responseKind:'approval',attentionSince:m===null?undefined:now-m*60000}));
  const data=require('../hud-brief')({terms,attention:[],activeApiChats:[]},now);
  for(const code of [source,i18n.translateJs(source)]){
    const block=code.slice(code.indexOf('function hudDayDifference('),code.indexOf('function hudDayPanel('))+'\n'+
      code.slice(code.indexOf('function hudWorkReason('),code.indexOf('function hudProgressSnapshot('));
    const {hudWorkPeriod,hudWorkWords,hudWaitCount}=vm.runInNewContext(block+'\n({hudWorkPeriod,hudWorkWords,hudWaitCount})');
    const base='threshold.approval.lt.10';
    const ask=(q,p=base+'.known')=>hudWorkPeriod(hudWorkWords(q),true,p);
    for(const [q,tail,ko,en] of [
      ['그럼 최소 몇 건이야?','min','최소 2건.','at least 2.'],
      ['그럼 최대 몇 건까지 가능해?','max','최대 3건.','up to 3.'],
      ['그중 대기 시간이 확인된 작업은 몇 건이야?','known','대기 시간 확인 3건. 10분 미만 최소 2건, 최대 3건.','Wait time known 3. Under 10 min · 2 to 3.'],
      ['그럼 제일 오래 기다린 건 몇 분째야?','longest','확인된 최장 대기 8분.','Longest known wait 8 min.']
    ]){
      assert.equal(ask(q),base+'.'+tail);
      const reply=hudWaitCount(ask(q),data);
      assert(reply.text.includes(code===source?ko:en),reply.text);
      assert(reply.text.endsWith(code===source?'대기 시간 미확인 1건.':'Wait time unknown 1.'));
    }
    assert.equal(ask('그중 입력 대기는 최소 몇 건이야?'),'threshold.input.lt.10.min');
    assert.equal(ask('그럼 전체 대기 시간은?'),'waitTime');
    assert.equal(ask('그중 최댓값은?'),base+'.max');
    assert.equal(ask('그중 확실히 넘은 건 몇 건이야?','threshold.all.gt.5'),'threshold.all.gt.5.min');
    assert.equal(ask('그럼 어제는?'),'pastProgress');
    assert.equal(ask('그럼 몇 건이나 대기 시간이 확인됐어?'),'known.approval');
    for(const q of ['그중 최소 몇 건인지 보내 줘','그중 확실히 넘은 건 몇 건이야?','그럼 최대 매출은?'])
      assert.equal(ask(q),undefined);
  }
});

test('a narrower wait question preserves the filter, without turning requests into commands',()=>{
  for(const code of [source,i18n.translateJs(source)]){
    const block=code.slice(code.indexOf('function hudDayDifference('),code.indexOf('function hudDayPanel('));
    const {retry,period}=vm.runInNewContext(block+'\n({retry:hudWorkRetry,period:(q,p)=>hudWorkPeriod(hudWorkWords(q),true,p)})');
    for(const op of ['ge','gt','lt','le']){
      const prev='threshold.all.'+op+'.30';
      assert.equal(period('그중 승인 요청은 몇 개야?',prev),'threshold.approval.'+op+'.30');
      assert.equal(period('그중에서 로그인과 입력은 각각 몇 건이야?',prev),'threshold.login+input.'+op+'.30');
      assert.equal(period('그중 십 분 이하는?',prev),'threshold.all.le.10');
      assert.equal(period('허브 승인이 필요한 작업은 몇 건이야?',prev),'approvalCount');
      assert.equal(period('그중 승인은 모두 승인해 줘',prev),undefined);
    }
    assert.equal(period('그중 전송 확인은 몇 건이야?','unknown.all'),'unknown.delivery');
    for(const q of ['한번더시도해줘','방금거다시조회해줘','다시불러줘','재시도부탁해'])assert.equal(retry(q),true);
    for(const q of ['다시해줘','다시읽어줘','다시승인해줘','재시도하지마','코덱스:재시도'])assert.equal(retry(q),false);
  }
});

test('large queues preserve minute boundaries in both languages and reject corrupt triples',()=>{
  const now=Date.now();
  const terms=Array.from({length:200},(_,i)=>({exited:null,needsInput:true,attentionSince:now-(i+1)*60000}));
  for(const [code,full,limited] of [[source,'응답 대기 200건. 30분 이상 171건.','응답 대기 200건. 30분 이상 최소 64건, 최대 200건. 조건 확인 불가 136건.'],
    [i18n.translateJs(source),'Waiting 200. At least 30 min · 171.','Waiting 200. At least 30 min · 64 to 200. Could not classify 136.']]){
    const data=require('../hud-brief')({terms,attention:[],activeApiChats:[]},now);
    const text=code.slice(code.indexOf('function hudWorkReason('),code.indexOf('function hudProgressSnapshot('));
    const count=vm.runInNewContext(text+'\nhudWaitCount');
    const run=()=>count('threshold.all.ge.30',data);
    assert.equal(run().text,full);
    data.waitTriples.input.unshift(202,1,0);
    assert.equal(run().retry,true);
    delete data.waitTriples;
    assert.equal(run().text,limited);
    const below=count('threshold.all.lt.30',data);
    assert.equal(below.text,code===source?'응답 대기 200건. 30분 미만 최대 136건. 조건 확인 불가 136건.':
      'Waiting 200. Under 30 min · up to 136. Could not classify 136.');
    assert.doesNotMatch(run().text,/대기 시간 미확인|Wait time unknown/);
  }
});

test('reverse day comparisons preserve direction, incomplete data and localization',()=>{
  for(const [code,more,less,outside] of [
    [source,/오늘 3건, 어제 6건으로 어제가 3건 더 많았어요/,/어제가 2건 더 적었어요/,/오늘은 조회 범위 밖/],
    [i18n.translateJs(source),/Today 3.*Yesterday 6.*3 more than today/,/2 fewer than today/,/Today is outside the available history/]
  ]){
    const {hudWorkPeriod:period,hudDayDifferenceText:summary}=work(code);
    const q='오늘보다어제성공이몇건더적었어';
    assert.equal(period(q,false),undefined);
    assert.equal(period(q,true),'diff.reverse.ok');
    assert.equal(period('허브어제는오늘보다실패가몇건더많았어',false),'diff.reverse.issue');
    assert.equal(period('오늘보다어제매출이얼마나더많아',true),undefined);
    const days={today:{ok:3,total:3},yesterday:{ok:6,total:6}};
    assert.match(summary(days,'reverse.ok'),more);
    days.yesterday.ok=1;
    assert.match(summary(days,'reverse.ok'),less);
    Object.assign(days.today,{partial:true,total:0,ok:0});
    assert.match(summary(days,'reverse.ok'),outside);
    assert.doesNotMatch(summary(days,'reverse.ok'),/더 많|더 적|more than|fewer than/);
  }
});
