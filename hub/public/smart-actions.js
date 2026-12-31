'use strict';
window.smartCheckSummary=function(checks) {
  let passed=0, failed=0, errors=0, ok=0, regressions=0;
  for(const c of checks){
    passed+=c.count || c.passedCount || 0;
    failed+=c.failedCount || 0;
    if(c.failed) errors++;
    else if(!c.count) ok++;
    if(c.regression) regressions++;
  }
  return [passed && '테스트 통과 '+passed, failed && '테스트 실패 '+failed,
    ok && '명령 성공 '+ok, errors && '명령 실패 '+errors, regressions && '회귀 '+regressions].filter(Boolean).join(' · ');
};
function smartSummary(row,turn,planned) {
  const parts=[progressLabels[progressDisplayStatus(row)] || '상태 확인 중'];
  const duration=ms=>Math.floor(ms/60000)+'분 '+Math.floor(ms/1000)%60+'초';
  if(row.endedAt>=row.startedAt) parts.push('소요 '+duration(row.endedAt-row.startedAt));
  if(row.status==='done' && row.history?.at(-1)?.percent===100 && row.endedAt){
    const history=row.history.slice(0,-1);
    const eta=progressEstimate({...row,history,percent:history.at(-1)?.percent,endedAt:null},'running',planned);
    if(eta){
      const diff=row.endedAt-eta.finish;
      parts.push('기록 기준 예상 '+new Date(eta.finish).toTimeString().slice(0,5)+' · 실제 '+new Date(row.endedAt).toTimeString().slice(0,5),
        Math.abs(diff)<1000?'예상과 일치':'예상보다 '+duration(Math.abs(diff))+(diff>0?' 늦음':' 빠름'));
    }
  }
  const files=turn?.files || [];
  if(files.length){
    parts.push('변경 파일 '+new Set(files.map(f=>f.path)).size+'개'+(turn.moreFiles?' 이상':''));
    if(!turn.moreFiles && files.every(f=>Number.isInteger(f.added)&&Number.isInteger(f.removed)))
      parts.push('누적 +'+files.reduce((n,f)=>n+f.added,0)+' −'+files.reduce((n,f)=>n+f.removed,0));
  }
  const plan=turn?.plan || row.activity?.plan;
  if(plan) parts.push('계획 '+plan.done+'/'+plan.total+' 완료');
  if(row.previousAttempts?.length) parts.push('재시도 '+row.previousAttempts.length+'회');
  if(row.usage?.tokens){
    parts.push('관측 '+row.usage.tokens.toLocaleString()+' 토큰');
    if(Number.isFinite(row.usage.usd)) parts.push('API 환산 추정 $'+row.usage.usd.toFixed(4));
  }
  parts.push(window.smartCheckSummary(turn?.checks?.length?turn.checks:row.activity?.checks || []));
  return parts.filter(Boolean).join(' · ');
}
function smartInterval(ms){
  if(!Number.isFinite(ms)||ms<0)return '미확인';
  if(ms<1000)return Math.round(ms)+'ms';
  return ms<60000?+(ms/1000).toFixed(1)+'초':Math.floor(ms/60000)+'분 '+Math.floor(ms/1000)%60+'초';
}
function smartTimingReport(row){
  const spans=smartTiming(row);
  if(!spans.length)return '';
  const [name,ms]=spans[0];
  return '<details data-smart-timing><summary>시간 분석 · 최장 '+esc(name)+' '+smartInterval(ms)+'</summary>'+
    spans.map(([n,v])=>'<div><span>'+esc(n)+'</span><meter aria-label="'+esc(n)+'" max="'+ms+'" value="'+v+'"></meter>'+smartInterval(v)+'</div>').join('')+
    '<small>진행 보고 사이의 경과 시간입니다. '+
    (!row.waits||row.partialWaits?'일부 대기 시간은 구분할 수 없습니다.':'기록된 승인·답변 대기는 단계에서 제외합니다.')+'</small></details>';
}
function smartSignals(row,turn,term,checks){
  const channel={terminal:'터미널',direct:'직접 실행',structured:'구조화 채팅'}[row.channel];
  const current=term && term.agent===row.agent && row.channel==='terminal' && term.exited==null;
  const signals=[row.history?.length && '진행 보고',(turn?.plan||row.activity?.plan)&&'계획',
    row.activity?.contextPct!=null && '컨텍스트 약 '+row.activity.contextPct+'%',checks.length && '검증',row.usage?.tokens && '사용량'].filter(Boolean);
  let delivery='';
  if(current && !term.projectTask){
    delivery=term.agent==='codex' && term.supportsFollowup
      ? '작업 중 추가 요청 지원 · 채팅 도구에서 현재 작업에 반영 또는 작업 완료 후 실행 선택'
      : term.supportsAfterTurn ? '채팅 도구에서 작업 완료 후 실행 선택 가능'
      : '일반 전송 · 이 연결은 즉시 반영과 완료 후 실행을 따로 선택할 수 없습니다';
  }
  return [row.agent,channel,signals.length?'수신한 정보 '+signals.join(' · '):'추가 정보 미수신',delivery].filter(Boolean).join(' / ');
}
function smartSlowChecks(checks){
  if(checks.length<2)return '';
  return [['waitMs','최장 대기'],['runMs','최장 실행']].map(([key,title])=>{
    let index=-1;
    checks.forEach((c,i)=>{
      if(Number.isFinite(c[key]) && c[key]>(checks[index]?.[key]||0))index=i;
    });
    if(index<0)return '';
    const check=checks[index];
    return '<div>'+title+' · #'+(index+1)+' '+esc(check.command||'검증')+' · '+smartInterval(check[key])+'</div>';
  }).join('');
}
function smartCheckTrend(c){
  const lines=[];
  if(c.streak>1)lines.push('같은 명령 '+c.streak+'회 연속 실패');
  if(Number.isFinite(c.delta)){
    const label=c.metric==='runMs'?'실행':'도구 보고';
    lines.push('직전 '+label+' 대비 '+(c.delta===0?'동일':smartInterval(Math.abs(c.delta))+(c.delta>0?' 증가':' 감소')));
  }
  for(const [name,n] of c.failures||[])lines.push((n>1?n+'회 연속 실패':'실패')+' · '+name);
  for(const name of c.recovered||[])lines.push('다시 통과 · '+name);
  return lines.map(s=>'<br>'+esc(s)).join('');
}
window.smartActions=async function(row,turn,section,planned=[],recent=[],term) {
  const files=turn?.files||[],checks=turn?.checks?.length?turn.checks:row.activity?.checks||[],runs=turn?.runs||[];
  const group=(name,body)=>'<details data-report="'+name+'" '+(section===name?'open':'')+'>'+body+'</details>';
  const status=progressDisplayStatus(row), history=row.history||[], latest=history.at(-1);
  const percent=n=>Number.isFinite(n)?n+'%':'';
  const clock=at=>at?new Date(at).toLocaleTimeString('ko-KR',{hour12:false}):'';
  const failed=checks.filter(c=>c.failed).length+runs.filter(r=>r.status==='fail').length;
  const heading=status==='running'?'진행 중':progressLabels[status]||'상태 확인 중';
  const text=s=>esc(String(s||''));
  const drawerTitle = document.documentElement.lang === 'en' ? 'Progress · Task details' : '진행 보고 · 작업 상세';
  const host=openDrawer({title:drawerTitle,width:640,focus:true,footerHTML:'<details style="width:100%"><summary style="cursor:pointer">작업 도구</summary><div class="row" data-tools style="flex-wrap:wrap;max-height:28dvh;overflow:auto;gap:var(--sp-1)"></div></details>',bodyHTML:
    '<section data-smart-report style="overflow-wrap:anywhere;line-height:1.65">'+
    '<header data-summary><strong>'+text(heading)+'</strong><b>'+percent(row.percent??latest?.percent)+'</b></header>'+
    (latest?'<p>'+text(progressText(latest.message))+'</p>':'')+
    '<div data-warnings role="status"></div><div data-reviews></div>'+
    group('history','<summary>진행 기록 · '+history.length+'건</summary>'+
      history.slice().reverse().map(h=>'<div class="smart-step"><time>'+text(clock(h.at))+'</time><b>'+percent(h.percent)+'</b><span><small>'+text(phaseLabel(progressPhase(h.message,h.percent)))+'</small> '+text(progressText(h.message))+'</span></div>').join('')+
      (row.deliveredAt?'<small>'+text(clock(row.deliveredAt))+' CLI 전달</small> ':'')+
      (row.startedAt?'<small>'+text(clock(row.startedAt))+' 허브 접수</small>':'')+
      '<details><summary>원래 요청과 대조</summary><div data-scope></div></details>')+
    (files.length||section==='files'?group('files','<summary>변경 파일 · '+files.length+'개'+(turn?.moreFiles?' 이상':'')+'</summary>'+files.map((f,i)=>
      '<button type="button" class="ghost btn-sm" style="white-space:normal;text-align:start" data-diff="'+i+'" '+(f.hasDiff?'':'disabled')+'>'+text(f.path)+' '+(hubLineCounts(f)||(f.hasDiff?'줄 수 미확인':'비교 기록 없음'))+'</button>').join('')):'')+
    (checks.length+runs.length||section==='checks'?group('checks','<summary>검증 결과 · '+(checks.length+runs.length)+'건'+(failed?' <span class="smart-failed">실패 '+failed+'건</span>':'')+'</summary>'+
      (turn?.moreChecks||row.activity?.moreChecks?'<small>검증이 많아 일부 결과만 표시합니다.</small>':'')+
      smartSlowChecks(checks)+checks.map((c,i)=>'<div data-smart-check><b>#'+(i+1)+' '+text(c.regression?'이전 통과 후 실패':c.failed?'실패':c.count?'테스트 '+c.count+'개 통과':'종료 코드 0')+'</b> <code>'+text(c.command||'검증')+'</code>'+
        '<br>검증 대기 '+smartInterval(c.waitMs)+' · 명령 실행 '+smartInterval(c.runMs)+
        (c.durationMs!=null?' · 테스트 도구 보고 '+smartInterval(c.durationMs):'')+smartCheckTrend(c)+'</div>').join('')+
      runs.map(r=>'<div>'+text(r.kind)+' · '+text(r.status)+' '+text(r.path)+'</div>').join('')):'')+
    '<details data-report="extra"><summary>실행 정보와 추가 도구</summary>'+
    '<div>'+text(smartSummary(row,turn,planned))+'</div>'+
    smartTimingReport(row)+smartUsageReport(row,recent,state.terms||[])+
    '<div data-smart-signals>'+text(smartSignals(row,turn,term,checks))+'</div>'+
    '<div role="status" data-health>연결 상태 확인 중…</div><div data-project-context></div><div data-impact></div></details></section>'});
  const view=host.querySelector('[data-smart-report]');
  view.querySelectorAll('[data-diff]').forEach(b=>{
    const f=files[b.dataset.diff];
    bindWorkReview(b,turn.sid,f.id,f.path);
    b.onclick=()=>openChatWorkDiff(turn.sid,f.id,f.path,turn.cwd,turn);
  });
  window.smartTools?.(view,row,turn);
  const extra=view.querySelector('[data-report="extra"]');
  for(const item of [...view.children]){
    if(item.matches('details:not([data-report]),button'))extra.append(item);
  }
};
