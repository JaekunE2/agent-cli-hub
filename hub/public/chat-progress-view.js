'use strict';

const progressLabels = {
    sending:'요청 전송 중',running:'작업 진행률',approval:'사용자 승인 대기',waiting:'사용자 답변 대기',
    reconnecting:'연결 복구 중',failed:'작업 실패',stopped:'작업 중단',done:'작업 완료',
    answered:'응답 완료',unverified:'완료 확인 필요','no-report':'진행률 정보 없음',
};
// A final reply can end the turn without certifying 100% task completion.
function progressDisplayStatus(row) {
  return row?.status==='unverified' && row.reason==='report' ? 'answered' : row?.status;
}
function progressSummary(data,offline) {
  const row=data.recent?.find(item=>item.requestId===data.currentId);
  const status=offline && !row?.endedAt ? 'reconnecting' : progressDisplayStatus(row);
  const label=status==='running' && row.confirming ? '응답 대기 중' : progressLabels[status] || '다음 요청부터 적용';
  return {row:status==='answered' ? {...row,percent:null,message:''} : row,status,label};
}

window.createProgressView = host => {
  host.innerHTML = `<button class="ghost" type="button" aria-expanded="false" title="진행 기록">
    <strong></strong><span class="smart-value"></span><time></time>${ICO.chevDown}</button>
    <div class="smart-meter" role="progressbar" aria-label="AI 작업 진행률"><i></i></div>
    <div class="smart-note" aria-live="polite"></div>
    <div class="smart-log" tabindex="0" role="region" aria-label="진행 기록" hidden><select aria-label="요청별 진행 기록"></select>
      <details hidden><summary></summary><ul></ul></details><ol></ol></div>`;
  const get = sel => $(sel,host);
  const button=get('button'), meter=get('.smart-meter'), note=get('.smart-note');
  const log=get('.smart-log'), select=get('select'), list=get('ol');
  let key, data, row, choices;
  const clock = at => new Date(at).toTimeString().slice(0,8);
  function tick() {
    if (!row) return;
    const entry=row.history?.at(-1);
    if (row.status==='running' && entry && entry.at<=Date.now()-60000 && !note.dataset.stamp) {
      note.dataset.stamp=String(entry.at);
      const last=document.documentElement.lang==='en'?'Last report':'마지막 보고';
      note.textContent=note.title=last+' '+clock(entry.at)+' · '+row.message;
    }
    const s = Math.max(0,Math.floor(((row.endedAt || Date.now())-row.startedAt)/1000));
    get('time').textContent = [Math.floor(s/3600),Math.floor(s/60)%60,s%60].slice(s>=3600?0:1)
      .map(n=>String(n).padStart(2,'0')).join(':');
  }
  function history() {
    if (log.hidden) return;
    const recent=data.recent || [];
    const selected = recent.find(r=>r.requestId===select.value) || row || recent[0];
    const options=recent.map(r=>[`${clock(r.startedAt)} · ${r.agent} · ${progressLabels[progressDisplayStatus(r)]}`,r.requestId]);
    const signature=JSON.stringify(options);
    if (choices!==signature) {
      choices=signature;
      select.replaceChildren(...options.map(pair=>new Option(...pair)));
    }
    if (selected) select.value=selected.requestId;
    select.hidden=recent.length<2;
    const attempts=selected?.previousAttempts || [];
    const earlier=get('details');
    earlier.hidden=!attempts.length;
    if(earlier.dataset.id!==selected?.requestId) {
      earlier.open=false;
      earlier.dataset.id=selected?.requestId || '';
      earlier.querySelector('summary').textContent='이전 시도 · '+attempts.length;
      earlier.querySelector('ul').replaceChildren(...attempts.map(attempt=>{
        const li=document.createElement('li');
        li.textContent=clock(attempt.startedAt)+' · '+progressLabels[progressDisplayStatus(attempt)];
        return li;
      }));
    }
    const items=selected?.history || [];
    if (!items.length) { list.innerHTML='<li>진행 기록이 없습니다.</li>'; return; }
    if (list.dataset.id!==selected.requestId) {
      list.dataset.id=selected.requestId;
      list.replaceChildren();
      log.scrollTop=0;
    }
    while (list.firstChild && list.firstChild.entry!==JSON.stringify(items[0])) list.firstChild.remove();
    while (list.childElementCount>items.length) list.lastChild.remove();
    for (const r of items.slice(list.childElementCount)) {
      const li=document.createElement('li');
      li.entry=JSON.stringify(r);
      li.innerHTML=`<time>${clock(r.at)}</time><b>${r.percent==null?'—':r.percent+'%'}</b><span>${esc(r.message)}</span>`;
      list.append(li);
    }
  }
  select.onchange=history;
  function expand(open) {
    log.hidden=!open;
    button.setAttribute('aria-expanded',String(open));
    history();
  }
  button.onclick=()=>{
    expand(log.hidden);
    try { localStorage.setItem(key,log.hidden?'0':'1'); } catch {}
  };
  return { tick, paint(next,offline) {
    const last=row;
    data=next;
    host.hidden=!data.enabled;
    if (host.hidden) { row=null; return; }
    const summary=progressSummary(data,offline);
    const {status,label}=summary;
    row=summary.row;
    const number=row?.percent;
    host.dataset.status=status || 'idle';
    get('strong').textContent=label;
    get('.smart-value').textContent=number==null?'':'AI 추정 '+number+'%';
    get('time').hidden=!row;
    meter.hidden=!row || status==='no-report' || status==='answered';
    if (number==null) meter.removeAttribute('aria-valuenow');
    else meter.setAttribute('aria-valuenow',number);
    meter.firstChild.style.width=number==null?'':number+'%';
    const unknown = row?.agent==='cursor' && row.channel==='terminal' && status==='running' && number==null;
    note.textContent = note.title = row?.message || (unknown?'Cursor 응답을 식별할 수 없어 진행률을 확인 중입니다.':status==='running'?'AI가 작업 내용을 확인하고 있습니다.':label);
    delete note.dataset.stamp;
    note.hidden=!row || (!row.message && status!=='running');
    if(status==='unverified'){
      note.hidden=false;
      note.textContent=note.title=({checks:'확인되지 않은 도구 실행이 있습니다. 실행 결과를 확인하세요.',
        reply:'최종 답변을 확인하지 못했습니다. 대화 기록을 확인하세요.'})[row.reason] || '대화와 검증 결과를 확인하세요.';
    }
    tick();
    if (row?.requestId!==last?.requestId) select.value='';
    const storage='ach-progress-history:'+data.key;
    if (key!==storage) {
      key=storage;
      let open=false;
      try { open=localStorage.getItem(key)==='1'; } catch {}
      expand(open);
    } else history();
  }};
};
