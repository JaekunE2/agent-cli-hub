'use strict';
window.HubEvidence=(()=>{
  const feeds=new WeakMap();
  function capture(host,messages,sid,runsByMessage,offset,cwd,calls) {
    const turns=new Map();
    const previous=new Map();
    let turn;
    messages.forEach((m,i)=>{
      const checks=(m.workResult?.checks||[]).map(c=>{
        const key=c.checkKey||c.command;
        if(!key)return c;
        const prior=previous.get(key);
        const failed=new Map();
        for(const name of c.failureNames||[])failed.set(name,(prior?.failed.get(name)||0)+1);
        const recovered=(c.passedNames||[]).filter(name=>prior?.failed.has(name));
        const streak=c.failed?(prior?.streak||0)+1:0;
        const metric=['runMs','durationMs'].find(k=>Number.isFinite(c[k])&&Number.isFinite(prior?.check[k]));
        const delta=metric?c[metric]-prior.check[metric]:undefined;
        previous.set(key,{check:c,failed,streak});
        return {...c,regression:!!(c.failed && prior && !prior.streak),streak,delta,metric,
          failures:[...failed],recovered};
      });
      if (m.role==='user') {
        turn=null;
        if (!m.smartRequestId) return;
        turn={sid,cwd,messages,earlier:()=>turns,request:m.text,answers:[],files:[],checks:[],runs:[],calls};
        turns.set(m.smartRequestId,turn);
      } else if (turn && m.role==='assistant') {
        if (m.workResult?.plan) turn.plan=m.workResult.plan;
        if (m.workResult?.moreChecks) turn.moreChecks=true;
        if (m.workResult?.moreFiles) turn.moreFiles=true;
        turn.answers.push(m.text);
        for (const f of m.workResult?.files||[]) turn.files.push({...f,id:m.workResult.id});
        turn.checks.push(...checks);
        const runs=runsByMessage.get(offset+i);
        if (runs) turn.runs.push(...runs);
      }
    });
    feeds.set(host,turns);
    const log=host.closest('.chat-scroll')?.parentElement?.querySelector('.smart-log');
    log?.refreshEtaPlan?.();
    if (log?.smartRow && !log.hidden) attach(log,log.smartRow);
  }
  function attach(log,row) {
    log.smartRow=row;
    const host=log.closest('.chat-progress-host')?.parentElement?.querySelector('#chatMsgsHost');
    const turn=feeds.get(host)?.get(row?.requestId);
    let block=log.querySelector('[data-evidence]');
    if (!row) {block?.remove();return;}
    if (!block) {
      block=document.createElement('div');
      block.className='row';block.dataset.evidence='';
      block.style.cssText='flex-wrap:wrap;gap:var(--sp-1)';
      log.querySelector('.smart-picker')?.after(block);
    }
    const checks=turn?.checks?.length?turn.checks:row.activity?.checks||[];
    const failures=checks.filter(c=>c.failed).length;
    // Keep focus and in-progress clicks on the same request, with fresh data at click time.
    if (block.row?.requestId !== row.requestId) block.replaceChildren();
    block.turn=turn;
    block.row=row;
    const add=(label,action,failed=false)=>{
      let b=block.querySelector('[data-action="'+action+'"]');
      if(!b){
        b=document.createElement('button');
        b.dataset.action=action;
        b.type='button';
        b.className='btn-sm ghost';
        b.onclick=()=>{
          if(!b.isConnected || block.row!==log.smartRow)return;
          window.smartActions(block.row,block.turn,action,plannedPhases(log,block.row.requestId),log.smartRecent,log.readSmartTerm?.());
        };
        block.insertBefore(b,action==='files'?block.querySelector('[data-action="checks"]'):null);
      }
      if(b.textContent!==label)b.textContent=label;
      b.toggleAttribute('data-failed',!!failed);
    };
    add('작업 상세','details');
    if(turn?.files.length)add('변경 비교 · '+turn.files.length,'files');
    else block.querySelector('[data-action="files"]')?.remove();
    if (turn || checks.length) {
      const runs=turn?.runs||[];
      const failed=failures+runs.filter(r=>r.status==='fail').length;
      const total=checks.length+runs.length;
      add(failed?'실패 '+failed+'건':total?'검증 결과 · '+total:'검증 기록 없음','checks',failed);
    } else block.querySelector('[data-action="checks"]')?.remove();
  }
  // Only use plans belonging to the exact SMART turn, never a session-wide checklist.
  function plannedPhases(log,id){
    const host=log.closest('.chat-progress-host')?.parentElement?.querySelector('#chatMsgsHost');
    const turn=feeds.get(host)?.get(id);
    if(!turn) return [];
    if(turn.phases) return turn.phases;
    const extract=text=>window.HUB_UX?.extractPlanSteps?.(text) || [];
    const selected=turn.request?.startsWith('아래 선택된 계획 항목만 순서대로 진행해 주세요');
    let steps=selected ? turn.request.split(/\r?\n/).slice(1) : extract(turn.request);
    if(!steps.length) {
      for(let i=turn.answers.length-1;i>=0;i--){
        steps=extract(turn.answers[i]);
        if(steps.length) break;
      }
    }
    const phases=steps.map(step=>progressPhase(step)[0]);
    return turn.phases=['test','post'].filter(phase=>phases.includes(phase));
  }
  return {capture,attach,plannedPhases};
})();

// Partition reported time once. Approval and reply waits can span several stages.
function smartTiming(row,now=Date.now()){
  const start=row.startedAt, end=row.endedAt??now;
  if(!Number.isFinite(start)||!(end>start))return [];
  const marks=(row.history||[]).filter(h=>h.at>=start && h.at<=end && h.percent!==100)
    .sort((a,b)=>a.at-b.at);
  const first=marks[0]?.at??end;
  const intervals=[];
  if(row.deliveredAt>=start && row.deliveredAt<=first)
    intervals.push([start,'CLI 전달 전'],[row.deliveredAt,'첫 보고 전']);
  else intervals.push([start,'첫 보고 전']);
  for(const m of marks) intervals.push([m.at,phaseLabel(progressPhase(m.message,m.percent))]);
  const waits=[...(row.waits||[])];
  if(row.waitingSince)waits.push({kind:row.status,start:row.waitingSince,end});
  const totals=new Map();
  function add(name,ms){if(ms>0)totals.set(name,(totals.get(name)||0)+ms);}
  intervals.forEach(([at,name],i)=>{
    const until=intervals[i+1]?.[0]??end;
    for(const wait of waits){
      const from=Math.max(at,wait.start), to=Math.min(until,wait.end);
      if(to<=from)continue;
      add(name,from-at);
      add(wait.kind==='approval'?'승인 대기':'답변 대기',to-from);
      at=to;
    }
    add(name,until-at);
  });
  return [...totals].sort((a,b)=>b[1]-a[1]);
}
