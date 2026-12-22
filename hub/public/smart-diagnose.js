'use strict';
window.smartDiagnose=async(view,term,cwd,turn)=>{
  const health=view.querySelector('[data-health]');
  const route=location.pathname.match(/^\/h\/[^/]+\//)?.[0];
  const query=new URLSearchParams({term:term?.id||'',startedAt:term?.startedAt||''});
  if(route) query.set('route',location.origin+route);
  const [runtime,overlap,agents]=await Promise.allSettled([
    api('/api/smart/health?'+query,{requireOk:true}),
    cwd&&!term?.remoteRun?api('/api/session/edit-overlaps?'+new URLSearchParams({cwd}),{requireOk:true}):null,
    window.HUB_DIRECT_CLI?.getCandidates?.()
  ]);
  if (!view.isConnected) return;
  const s=runtime.value, issues=overlap.value?.overlaps;
  const lines=[
    !s?'허브 응답 확인 필요':s.restart?'서버 반영 필요':'서버 버전 일치 · '+s.running,
    s?.terminal==='alive'?'터미널 연결됨':s?.terminal==='exited'?'터미널 종료':'터미널 미확인',
    s?.relay?'릴레이 연결됨':'릴레이 연결 미확인',
    s?.external==null?'외부 경로 미확인':s.external?'릴레이 경로 일치':'릴레이 경로 불일치',
    issues?.length?'동시 편집 주의 · '+issues.map(f=>f.path).join(', '):issues?'기록된 편집 충돌 없음':'편집 충돌 미확인'
  ];
  const choices=(agents.value||[]).filter(c=>!c.disabled && c.agent && Math.max(c.fiveH||0,c.weekly||0)<100);
  const score=c=>{
    const samples=(turn?.calls||[]).filter(r=>r.agent===c.agent && r.endedAt>r.startedAt);
    const sec=samples.length?samples.reduce((s,r)=>s+(r.endedAt-r.startedAt),0)/samples.length/1000:30;
    const code=/git|code|코드|테스트|수정/i.test(turn?.request||'');
    return Math.max(c.fiveH??50,c.weekly??50)+Math.min(sec,120)/6-(c.agent===(code?'codex':'claude')?10:0);
  };
  const best=choices.sort((a,b)=>score(a)-score(b))[0];
  lines.push(best?'추천 AI · '+best.agent:'사용 가능한 AI 확인 필요');
  health.replaceChildren(...lines.map(t=>{const el=document.createElement('div');el.textContent=t;return el;}));
};
