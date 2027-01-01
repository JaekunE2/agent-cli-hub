'use strict';
const now=Date.now();
exports.seed=p=>{
  p.autopilot=true;
  p.maxConcurrent=4;
  const times=[
    [['writing',145],['review',114],['done',105]],
    [['starting',105],['writing',102],['awaiting-input',39]],
    [['starting',105],['writing',100]],
    [['writing',80],['review',56],['retry-queued',34]],
    [['writing',69],['review',38],['merge-pending',21]],
    [['dependency',148]],
    [['starting',27],['writing',24]]
  ];
  p.tasks=['공통 응답 형식','폴더 목록 API','폴더 설정 화면','예약 목록 필터','빈 상태 안내','회귀 검사','검색 결과 정렬']
    .map((title,i)=>({title,id:'t'+i,detail:'',after:i===5?['t1','t2']:[],termId:'',
      stage:['done','doing','doing','review','merge','planned','doing'][i],
      timeline:times[i].map(([phase,s])=>({phase,at:now-1000*s}))}));
  const t=p.tasks;
  Object.assign(t[1],{writePaths:['src/routes.js'],reviewStatus:'awaiting-input',reviewNote:'실행 승인 대기'});
  Object.assign(t[2],{writePaths:['src/ui.js'],checks:['[src/ui.js] 빈 상태 문구가 있다','목록을 열면 폴더가 보인다'],
    earlyTimes:[{at:now-32000,end:now-25000}]});
  t[3].reviewStatus='retry-queued';
  t[4].reviewStatus='merge-pending';
  t[6].lastRun={agent:'claude-api',apiChatId:'api-6',source:'task',startedAt:now-24000};
};
exports.setup=async(p,item)=>{
  await p.clock.setFixedTime(new Date(now));
  const terms=[1,2].map(i=>({id:String(i),agent:i===1?'codex':'claude',title:'CLI',cwd:item.cwd,
    status:i===1?'idle':'busy',exited:null,startedAt:now-75000,projectTask:{projectId:item.id,taskId:'t'+i}}));
  await p.route('**/api/overview*',async r=>{
    const response=await r.fetch();
    await r.fulfill({response,json:{...await response.json(),terms,structuredStates:{'api-6':'working'}}});
  });
};
exports.test=require('./project-history-parity-time-view.cjs');
