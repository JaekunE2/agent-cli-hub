'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {runInNewContext} = require('node:vm');
const {newRequest, report, transition} = require('../chat-progress-state');
const {timeline,groups}=runInNewContext(readFileSync(require.resolve('../public/chat-progress-view.js'),'utf8')
  +'\n({timeline:progressTimeline,groups:progressGroups})',{window:{}});
test('요청 전환과 재시도는 동일 요청의 추정치 변경과 구별한다',()=>{
  const report=(at,percent,message='설계')=>({at,percent,message});
  const recent=[
    {requestId:'next',history:[report(4,15),report(5,40),report(6,25)],
      previousAttempts:[{startedAt:3,history:[report(3,35,'테스트')]}]},
    {requestId:'first',history:[report(1,50),report(2,80)]}
  ];
  const labels=Array.from(timeline(recent),r=>r.divider).filter(Boolean);
  assert.deepEqual(labels,['진행률 재산정 · 40% → 25%','실패 후 재시도 · 35% → 15%','새 요청 · 80% → 35%']);
});
test('답변 종료는 마지막 추정치를 보존하며 다음 요청과 분리한다',()=>{
  const rows=[80,55,5,65,93].map((percent,i)=>({
    startedAt:20-2*i,endedAt:21-2*i,status:'unverified',reason:'report',percent
  }));
  assert.deepEqual(Array.from(groups(rows),g=>g[0].percent),[80,55,5,65,93]);
  for(const reason of ['checks','reply'])assert.equal(groups([rows[0],{...rows[1],reason}]).length,1);
  assert.equal(groups([{startedAt:18},rows[1]]).length,1);
});
test('검증된 완료 뒤에 시작한 요청을 새 작업으로 분리한다',()=>{
  const done={status:'done',percent:100,endedAt:5,startedAt:3};
  const sizes=rows=>Array.from(groups(rows),g=>g.length);
  assert.deepEqual(sizes([done,{}]),[2]);
  assert.deepEqual(sizes([{startedAt:5},done,{},done]),[1,2,1]);
  assert.deepEqual(sizes([{startedAt:4},done]),[2]);
  assert.deepEqual(sizes([{}, {...done,status:'unverified'}, {...done,percent:80}, {status:'failed'}]),[4]);
});
test('기존 SMART 보고에서 인용, 비교, 완료를 구분하고 명시 단계가 우선한다',()=>{
  const history=[
    [5,'지정한 파일을 수정하지 않고 UTF-8로 전체 내용을 확인합니다.'],
    [20,'예문에서 이미 끝낸 호스트 확인보다 앞으로 할 배포가 우선 분류됐습니다. 태그 판정 순서를 수정하겠습니다.'],
    [45,'보내주신 문장 그대로 테스트해 ‘후처리’ 오분류를 재현했습니다. 실제 배포 중인 경우와 배포 계획만 언급한 경우를 구분하고 있습니다.'],
    [80,'보내주신 15% 보고가 모바일과 데스크톱 크기의 테스트 화면에서 모두 ‘분석’으로 표시됐습니다.'],
    [100,'단위 테스트 56개와 브라우저 테스트를 통과하고 실행 중인 허브에서 수정본 제공을 확인했습니다.'],
    [30,'[Build] 테스트와 배포 계획을 확인했습니다.']
  ].map(([percent,message],at)=>({at,percent,message}));
  assert.deepEqual(Array.from(timeline([{history}]),r=>r.phase[0]).reverse(),
    ['analysis','analysis','test','test','done','dev']);
});
test('예정된 배포보다 실제로 보고한 작업을 태그로 표시한다',()=>{
  const phase=message=>timeline([{history:[{message,percent:15}]}])[0].phase[0];
  assert.equal(phase('두 DFC의 호스트와 등록 ID를 확인했습니다. PC1은 Bottom·Side1, PC2는 Side2·Top으로 업무를 배포하고 적용 상태까지 검증하겠습니다'),'analysis');
  assert.equal(phase('설계를 마쳤고, 배포하겠습니다'),'design');
  assert.equal(phase('배포 설정을 수정 중입니다'),'dev');
  assert.equal(phase('배포를 완료했습니다. 적용 상태를 검증 중입니다.'),'test');
  assert.equal(phase('서버에 배포 중입니다'),'post');
  assert.equal(phase('배포하겠습니다'),'general');
  assert.equal(phase('[설계] 배포 절차를 확인했습니다'),'design');
});
test('한 세션의 재시도와 추가 요청을 보고 시간순으로 통합하고 작업 유형을 구분한다',()=>{
  const entry=(at,message)=>({at,message,percent:at*10});
  const items=timeline([
    {requestId:'next',history:[entry(3,'구현 중'),entry(5,'결과 정리'),entry(6,'배포 후처리')]},
    {requestId:'first',history:[entry(2,'설계 중'),entry(4,'테스트 중')],
      previousAttempts:[{startedAt:0,history:[entry(1,'원인 분석')]}]}
  ]);
  assert.deepEqual(Array.from(items,r=>r.phase[0]),['post','summary','test','dev','design','analysis']);
  assert.equal(items[1].reason,'진행 중인 요청 계속');
  assert.equal(items[2].reason,'이전 요청 추가 보고');
});
const summary = runInNewContext(readFileSync(require.resolve('../public/chat-progress-view.js'),'utf8')
  + '\nprogressSummary', {window:{}});

test('정상 최종 답변은 100% 보고가 없어도 응답 완료로 표시하고 원본 이력은 유지한다',()=>{
  const row=newRequest('codex','terminal');
  report(row,80,'확인 중');
  transition(row,'done',{final:true});
  const view=summary({currentId:row.requestId,recent:[row]},true);
  assert.equal(view.status,'answered');
  assert.equal(view.label,'응답 완료');
  assert.equal(view.row.message,'');
  assert.equal(view.row.percent,null);
  assert.equal(view.row.history[0].percent,80);
  assert.equal(row.percent,80);
  assert.equal(row.status,'unverified');
});

test('검증 누락, 최종 답변 누락, 실패, 중단과 명시적 완료를 구분한다',()=>{
  for(const [status,info,expected] of [
    ['done',{final:true,unresolved:true},'unverified'], ['done',{},'unverified'],
    ['failed',{},'failed'], ['stopped',{},'stopped'], ['done',{final:true},'done']
  ]){
    const row=newRequest('agy','structured');
    report(row,80,'확인 중');
    if(expected==='done')report(row,100,'완료');
    transition(row,status,info);
    const view=summary({currentId:row.requestId,recent:[row]});
    assert.equal(view.status,expected);
    assert.equal(view.row.percent,expected==='done'?100:80);
  }
});
