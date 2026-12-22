'use strict';
window.HubEvidence=(()=>{
  const feeds=new WeakMap();
  function capture(host,messages,sid,runs,offset,cwd,calls) {
    const turns=new Map();
    let turn;
    messages.forEach((m,i)=>{
      if (m.role==='user') {
        turn=null;
        if (!m.smartRequestId) return;
        turn={sid,cwd,request:m.text,answers:[],files:[],checks:[],runs:[],calls};
        turns.set(m.smartRequestId,turn);
      } else if (turn && m.role==='assistant') {
        turn.answers.push(m.text);
        for (const f of m.workResult?.files||[]) turn.files.push({...f,id:m.workResult.id});
        turn.checks.push(...(m.workResult?.checks||[]));
        turn.runs.push(...runs.filter(r=>r.at===offset+i));
      }
    });
    feeds.set(host,turns);
    const log=host.closest('.chat-scroll')?.parentElement?.querySelector('.smart-log');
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
    const add=(label,action)=>{
      const b=document.createElement('button');
      b.type='button';b.className='btn-sm ghost';b.textContent=label;
      b.onclick=()=>window.smartActions(row,turn,action);
      block.append(b);
    };
    add('작업 상세','details');
    if (turn) {
      if(turn.files.length) add('변경 비교 · '+turn.files.length,'files');
      const failed=turn.checks.filter(c=>c.failed).length+turn.runs.filter(r=>r.status==='fail').length;
      const total=turn.checks.length+turn.runs.length;
      add(failed?'실패 '+failed+'건':total?'검증 결과 · '+total:'검증 기록 없음','checks');
    }
  }
  return {capture,attach};
})();
