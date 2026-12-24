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
window.smartActions=async function(row,turn,section,planned=[]) {
  const files=turn?.files||[],checks=turn?.checks||[],runs=turn?.runs||[];
  const group=(name,body)=>'<details '+(section===name?'open':'')+'>'+body+'</details>';
  const text=s=>esc(String(s||''));
  const host=openDrawer({title:'SMART · 작업 상세',width:640,focus:true,footerHTML:'<div class="row" data-tools style="flex-wrap:wrap;max-height:28dvh;overflow:auto;gap:var(--sp-1)"></div>',bodyHTML:
    '<section data-smart-report style="overflow-wrap:anywhere;line-height:1.65">'+
    '<strong data-summary>'+text(smartSummary(row,turn,planned))+'</strong>'+
    '<div role="status" data-health>연결 상태 확인 중…</div><div data-project-context></div><div data-reviews></div><div data-impact></div>'+
    group('details','<summary>요청과 진행 기록</summary><div data-scope></div>'+
      (row.startedAt?'<div>'+text(new Date(row.startedAt).toLocaleTimeString())+' · 허브 접수</div>':'')+
      (row.deliveredAt?'<div>'+text(new Date(row.deliveredAt).toLocaleTimeString())+' · CLI 전달</div>':'')+
      (row.history?.length?'<div>'+text(new Date(row.history[0].at).toLocaleTimeString())+' · 첫 진행 보고</div>':'')+
      (row.history||[]).map(h=>'<div>'+text(new Date(h.at).toLocaleTimeString())+' · '+text(h.message)+'</div>').join(''))+
    group('files','<summary>변경 비교 · '+files.length+'</summary>'+files.map((f,i)=>
      '<button type="button" class="ghost btn-sm" style="white-space:normal;text-align:start" data-diff="'+i+'" '+(f.hasDiff?'':'disabled')+'>'+text(f.path)+' '+(hubLineCounts(f)||(f.hasDiff?'줄 수 미확인':'비교 기록 없음'))+'</button>').join(''))+
    group('checks','<summary>검증 결과 · '+(checks.length+runs.length)+'</summary>'+
      checks.map(c=>'<div><b>'+text(c.regression?'이전 통과 후 실패':c.failed?'실패':c.count?'테스트 '+c.count+'개 통과':'종료 코드 0')+'</b> <code>'+text(c.command)+'</code>'+(c.durationMs!=null?' · '+(c.durationMs/1000).toFixed(1)+'초':'')+'</div>').join('')+
      runs.map(r=>'<div>'+text(r.kind)+' · '+text(r.status)+' '+text(r.path)+'</div>').join(''))+
    '</section>'});
  const view=host.querySelector('[data-smart-report]');
  view.querySelectorAll('[data-diff]').forEach(b=>{
    const f=files[b.dataset.diff];
    bindWorkReview(b,turn.sid,f.id,f.path);
    b.onclick=()=>openChatWorkDiff(turn.sid,f.id,f.path,turn.cwd,turn);
  });
  window.smartTools?.(view,row,turn);
};
