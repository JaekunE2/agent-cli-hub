'use strict';
window.HubEvidence=(()=>{
  const feeds=new WeakMap();
  function capture(host,messages,sid,runsByMessage,offset,cwd,calls) {
    const turns=new Map();
    const previous=new Map();
    let turn;
    messages.forEach((m,i)=>{
      const checks=(m.workResult?.checks||[]).map(c=>{
        const regression=!!(c.failed && c.command && previous.get(c.command));
        if(c.command)previous.set(c.command,!c.failed);
        return {...c,regression};
      });
      if (m.role==='user') {
        turn=null;
        if (!m.smartRequestId) return;
        turn={sid,cwd,messages,earlier:()=>turns,request:m.text,answers:[],files:[],checks:[],runs:[],calls};
        turns.set(m.smartRequestId,turn);
      } else if (turn && m.role==='assistant') {
        if (m.workResult?.plan) turn.plan=m.workResult.plan;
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
    if (block.turn===turn && block.row===row) return;
    block.turn=turn;block.row=row;
    block.replaceChildren();
    const add=(label,action,failed=false)=>{
      const b=document.createElement('button');
      b.dataset.action=action;
      if(failed)b.dataset.failed='';
      b.type='button';b.className='btn-sm ghost';b.textContent=label;
      b.onclick=()=>window.smartActions(row,turn,action,plannedPhases(log,row.requestId));
      block.append(b);
    };
    add('작업 상세','details');
    if (turn) {
      if(turn.files.length) add('변경 비교 · '+turn.files.length,'files');
      const failed=turn.checks.filter(c=>c.failed).length+turn.runs.filter(r=>r.status==='fail').length;
      const total=turn.checks.length+turn.runs.length;
      add(failed?'실패 '+failed+'건':total?'검증 결과 · '+total:'검증 기록 없음','checks',failed);
    }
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
