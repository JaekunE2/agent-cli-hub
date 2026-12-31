'use strict';
window.smartDiagnose=async(view,term,cwd,turn)=>{
  const health=view.querySelector('[data-health]');
  const route=location.pathname.match(/^\/h\/[^/]+\//)?.[0];
  const query=new URLSearchParams({term:term?.id||'',startedAt:term?.startedAt||''});
  if(route) query.set('route',location.origin+route);
  health.replaceChildren();
  const timing=document.createElement('details');
  timing.innerHTML='<summary>지연 측정</summary><span role="status"></span>';
  const recent=document.createElement('div');
  recent.className='ums';
  timing.append(recent);
  const update=()=>{
    const sample=hubReadPace.diagnosis();
    timing.querySelector('summary').textContent='지연 측정'+(sample.label?' · '+sample.label:'');
    recent.replaceChildren();
    const lines=[sample.detail,...sample.measurements].filter(Boolean);
    if(!lines.length)return;
    recent.append('최근 30초');
    for (const line of lines){
      const div=document.createElement('div');
      div.textContent=line;
      recent.append(div);
    }
  };
  update();
  view.append(timing);
  timing.ontoggle=async()=>{
    if(!timing.open||timing.busy)return;
    timing.busy=true;
    update();
    const output=$('span',timing);
    output.textContent='측정 중…';
    const start=performance.now();
    const frame=new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(Math.round(performance.now()-start)))));
    try{
      await api('/api/smart/health?'+query,{requireOk:true});
      const elapsed=Math.round(performance.now()-start);
      output.textContent=(route||window.HUB_RELAY?'릴레이 경유 왕복':'허브 왕복')+' '+elapsed+' ms · '+
        '화면 두 프레임'+' '+await frame+' ms';
    }catch(e){output.textContent=e.message;}
    finally{timing.busy=false;}
    const recent=term?.id && clientIncidents.find(row=>row.kind==='세션 전환' &&
      row.id===String(term.id) && row.at>=Math.max(term.startedAt||0,Date.now()-900000));
    if(recent) output.append(document.createElement('br'),'최근 세션 전환 · '+recent.detail);
  };
  function check(label,read,format) {
    const line=document.createElement('div');
    line.textContent=label+' · 확인 중…';
    health.append(line);
    Promise.resolve().then(read).catch(()=>null).then(data=>{
      if(!view.isConnected)return;
      line.textContent=format(data);
      if(label==='연결' && (!data||data.restart||data.relay===false||data.external===false) ||
         label==='동시 편집' && data?.overlaps?.length)
        view.querySelector('[data-warnings]')?.append(line);
    });
  }
  check('연결',()=>api('/api/smart/health?'+query,{requireOk:true}),s=>!s?'허브 응답 확인 필요':[
    s.restart?'서버 반영 필요':'서버 버전 일치 · '+s.running,
    s.terminal==='alive'?'터미널 연결됨':s.terminal==='exited'?'터미널 종료':'터미널 미확인',
    s.relay==null?'릴레이 미확인':s.relay?'릴레이 연결됨':'릴레이 연결 끊김',
    s.external==null?'':s.external?'릴레이 경로 일치':'릴레이 경로 불일치'
  ].filter(Boolean).join(' · '));
  if(cwd&&!term?.remoteRun) check('동시 편집',()=>api('/api/session/edit-overlaps?'+new URLSearchParams({cwd,context:'1'}),{requireOk:true}),data=>{
    const issues=data?.overlaps;
    if(data?.sessions) window.showProjectContext?.(view,data,turn);
    return issues?.length?'동시 편집 주의 · '+issues.map(f=>f.path).join(', '):issues?'기록된 편집 충돌 없음':'편집 충돌 미확인';
  });
  check('추천 AI',()=>window.HUB_DIRECT_CLI?.getCandidates?.(),agents=>{
    const choices=(agents||[]).filter(c=>!c.disabled && c.agent && Math.max(c.fiveH||0,c.weekly||0)<100);
    const score=c=>{
      const samples=(turn?.calls||[]).filter(r=>r.agent===c.agent && r.endedAt>r.startedAt);
      const sec=samples.length?samples.reduce((s,r)=>s+(r.endedAt-r.startedAt),0)/samples.length/1000:30;
      const code=/git|code|코드|테스트|수정/i.test(turn?.request||'');
      return Math.max(c.fiveH??50,c.weekly??50)+Math.min(sec,120)/6-(c.agent===(code?'codex':'claude')?10:0);
    };
    const best=choices.sort((a,b)=>score(a)-score(b))[0];
    return best?'추천 AI · '+best.agent:'사용 가능한 AI 확인 필요';
  });
};
