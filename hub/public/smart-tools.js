'use strict';
window.smartTools=function(view,row,turn) {
  const term=state.sel?.kind==='term'?state.terms.find(t=>String(t.id)===String(state.sel.id)):null;
  const cwd=turn?.cwd || term?.cwd;
  const actions=view.closest('.drw-panel').querySelector('[data-tools]');
  const add=(label,run)=>{
    const b=document.createElement('button');
    b.type='button'; b.className='ghost btn-sm'; b.textContent=label;
    b.onclick=run;actions.append(b);
  };
  const scope=view.querySelector('[data-scope]');
  if (turn) {
    const answer=[...turn.answers,...turn.files.map(f=>f.path)].join(' ').toLowerCase();
    const lines=turn.request.split(/\n+/).map(s=>s.trim()).filter(Boolean);
    scope.textContent='답변·파일에서 찾은 표현 기준 · 완료 판정 아님';
    for (const line of lines) {
      const words=line.toLowerCase().match(/[\p{L}\p{N}._/-]{2,}/gu)||[];
      const hit=words.some(w=>answer.includes(w));
      const item=document.createElement('div');
      item.textContent=(hit?'언급됨 · ':'확인 필요 · ')+line;
      scope.append(item);
    }
    add('작업 이어받기',()=>openSwitch(turn.sid,term?.id,{workHandoff:true}));
    const reviews=(turn.calls||[]).filter(c=>c.cooperation && c.startedAt>=row.startedAt && (!row.endedAt||c.startedAt<=row.endedAt));
    if (reviews.length) {
      const details=document.createElement('details');
      details.innerHTML='<summary>AI 회의 기록</summary>';
      for(const c of reviews) {
        const p=document.createElement('p');
        p.textContent=c.agent+' · '+c.status+' · '+(c.reply||'');
        if(c.status==='error') {
          details.open=true;
          const error=String(c.error||'위임 실패');
          const tip=/login|auth|로그인|401|403/i.test(error)?'계정 로그인을 확인하세요.':
            /quota|limit|한도|429/i.test(error)?'사용량과 재설정 시간을 확인하세요.':'연결 상태와 기존 응답을 확인하세요.';
          p.textContent=c.agent+' · '+error+' · '+tip+' ';
          const retry=document.createElement('button');
          retry.className='btn-sm'; retry.type='button';
          retry.textContent='검토만 다시 요청';
          retry.onclick=()=>window.retryHubReview(c,retry);
          p.append(retry);
        }
        details.append(p);
      }
      view.querySelector('[data-reviews]').append(details);
    }
    if (cwd) add('프로젝트 규칙으로 저장',()=>openProjectMemory(cwd,turn.request,'SMART'));
  } else scope.textContent='이 요청에 연결된 대화 기록이 없습니다.';
  if (cwd && !term?.remoteRun) {
    window.projectImpact?.(view,cwd);
    add('교차 검토',()=>openSessionWorkspaceTool(cwd,'review'));
    add('시점 비교·복원',()=>openSessionWorkspaceTool(cwd));
  }
  add('통합 명령창',()=>openCommandPalette());
  window.smartDiagnose(view,term,cwd,turn);
};
