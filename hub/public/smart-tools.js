'use strict';
// Compare only recorded runs. No shell execution or automatic rule writes.
function smartRuleTrial(view,turn,row,stage) {
  const sep='\n\n[Hub Trial]\n';
  const request=t=>t.request.split(sep)[0].trim();
  const base=request(turn);
  if(!base||!turn.cwd)return;
  const box=document.createElement('details');
  box.dataset.trial='';
  box.innerHTML='<summary>작업 규칙 비교</summary><small>같은 요청과 같은 검증 명령의 마지막 결과를 비교합니다. 실행 환경과 파일 상태는 다를 수 있습니다.</small>'+
    '<label>시험할 규칙<textarea rows="2" maxlength="1200" style="width:100%"></textarea></label>';
  view.append(box);
  const rule=$('textarea',box);
  rule.value=turn.request.split(sep)[1]||'';
  const earlier=[];
  for(const [id,t] of turn.earlier?.()||[]){
    if(id===row.requestId||t===turn)break;
    if(t.cwd===turn.cwd&&request(t)===base)earlier.push(t);
  }
  const current=turn.checks||[];
  workButton(box,'다시 실행할 초안 만들기',()=>{
    if(!rule.value.trim())return rule.focus();
    stage(base+sep+rule.value.trim());
  });
  const prior=earlier.at(-1);
  const result=document.createElement('div');
  box.append(result);
  if(!prior){
    result.textContent='불러온 대화에 같은 요청의 이전 실행이 없습니다.';
    return;
  }
  const byCommand=list=>new Map(list.filter(c=>c.command).map(c=>[c.command,c]));
  const a=byCommand(prior.checks), b=byCommand(current);
  const label=c=>c.failed?'실패':c.count?'테스트 통과 '+c.count:'종료 코드 0';
  let common=0, incomplete=false;
  for(const cmd of new Set([...a.keys(),...b.keys()])){
    const before=a.get(cmd), after=b.get(cmd);
    if(!before||!after){incomplete=true;continue;}
    common++;
    const line=document.createElement('div');
    line.textContent=cmd+' · '+label(before)+' → '+label(after);
    result.append(line);
    if(after.failed || (before.count||0)>(after.count||0))incomplete=true;
  }
  if(!common){result.textContent='공통 검증 명령이 없습니다.';return;}
  if(incomplete || !row.endedAt || row.status!=='done' || turn.runs?.some(r=>r.status==='fail')){
    result.append('검증 누락·실패 또는 진행 중인 작업이 있어 규칙 저장을 보류합니다.');
    return;
  }
  const tested=turn.request.split(sep)[1]?.trim();
  if(!tested)return;
  const adopt=workButton(box,'검증한 규칙 검토·저장',()=>openProjectMemory(turn.cwd,tested,'SMART'));
  rule.oninput=()=>{adopt.disabled=rule.value.trim()!==tested;};
}

function smartScope(view,turn,stage) {
  const files=[...new Set(turn.files.map(f=>f.path))];
  if(!files.length||!turn.cwd)return;
  const box=document.createElement('details');
  box.innerHTML='<summary>변경 범위</summary><small>이 탭에서 경로를 한 줄씩 지정하면 기록된 범위 밖 변경을 표시합니다.</small>'+
    '<textarea rows="2" style="width:100%" aria-label="허용 파일 또는 폴더"></textarea><div role="status"></div>';
  const key='reviewScope:'+turn.cwd;
  const input=$('textarea',box);
  try{input.value=sessionStorage.getItem(key)||'';}catch{}
  const normalize=s=>s.trim().replaceAll('\\','/').replace(/^\.\//,'').replace(/\/+$/,'');
  const cwd=normalize(turn.cwd);
  const path=s=>{const p=normalize(s);return p.startsWith(cwd+'/')?p.slice(cwd.length+1):p;};
  const paint=()=>{
    const roots=input.value.split('\n').map(path).filter(Boolean);
    const outside=roots.length?files.filter(f=>!roots.some(p=>path(f)===p||path(f).startsWith(p+'/'))):[];
    $('summary',box).textContent=outside.length?'⚠ 범위 밖 변경 · '+outside.length:'변경 범위';
    $('[role=status]',box).textContent=outside.join(' · ');
    view.querySelectorAll('[data-diff]').forEach(b=>{
      b.classList.toggle('work-outside',outside.includes(turn.files[b.dataset.diff].path));
    });
  };
  input.oninput=()=>{try{sessionStorage.setItem(key,input.value);}catch{}paint();};
  workButton(box,'이 범위로 요청 작성',()=>{
    if(!input.value.trim())return input.focus();
    stage('다음 경로 안에서만 작업하고, 다른 변경은 먼저 확인을 받으세요.'+'\n'+input.value.trim()+'\n');
  });
  paint();
  view.append(box);
}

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
    const target=artifactChatTarget();
    const stage=text=>{
      if(target && stageReviewInChat(text,[],target))view.closest('.drw-backdrop').close();
      else toast('작업한 세션의 채팅을 열어 주세요.');
    };
    smartRuleTrial(view,turn,row,stage);
    smartScope(view,turn,stage);
    const plan=turn.plan||row.activity?.plan;
    const remaining=plan && plan.total>plan.done ? '남은 계획 · '+(plan.total-plan.done):'';
    const failures=(turn.checks||[]).filter(c=>c.failed).map(c=>c.command);
    for(const r of turn.runs||[])if(r.status==='fail')failures.push(r.path);
    const files=[...new Set(turn.files.map(f=>f.path))];
    const brief=[remaining,failures.length?'검증 실패 · '+failures.length+' · '+failures.filter(Boolean).join(', '):'',
      files.length?'변경 파일 · '+files.join(', '):''].filter(Boolean).join('\n');
    add('작업 이어받기',()=>openSwitch(turn.sid,term?.id,{workHandoff:true,brief}));
    if((turn.checks||[]).some(c=>c.command))add('재검증 요청',()=>stage(
      '이전 검증의 안전성과 관련성을 확인하고 필요한 테스트만 다시 실행하세요.'+'\n'+
      [...new Set(turn.checks.map(c=>c.command).filter(Boolean))].join('\n')));
    for(const run of turn.runs||[])if(run.criteria&&run.path&&run.sid) {
      workButton(view,'다시 검사 · '+run.path,async e=>{
        const btn=e.currentTarget;
        btn.disabled=true;
        try{await rerunSavedVerification(run);toast('검사 결과를 기록했습니다.');}
        catch(err){toast(err.message);}
        finally{btn.disabled=false;}
      });
    }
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
    if (cwd && !turn.request.includes('[Hub Trial]')) add('프로젝트 규칙으로 저장',()=>openProjectMemory(cwd,turn.request,'SMART'));
  } else scope.textContent='이 요청에 연결된 대화 기록이 없습니다.';
  if (cwd && !term?.remoteRun) {
    window.projectImpact?.(view,cwd);
    add('교차 검토',()=>openSessionWorkspaceTool(cwd,'review'));
    add('시점 비교·복원',()=>openSessionWorkspaceTool(cwd));
  }
  add('통합 명령창',()=>openCommandPalette());
  window.smartDiagnose(view,term,cwd,turn);
};
