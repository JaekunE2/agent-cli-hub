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

const smartPhases = [
  ['post','후처리','Follow-up',/후처리|마무리|배포|재시작|릴리스|릴리즈|게시|푸시|deploy|publish|restart|post.process/i],
  ['summary','정리','Summary',/정리|요약|문서화|결과 보고|보고서|summari[sz]|documenting|cleanup/i],
  ['test','테스트','Test',/테스트|검증|회귀|재현|재검사|시험|통과|test(?:ing|s)?\b|verif|validat/i],
  ['design','설계','Design',/설계|기획|계획|구상|방향 결정|design|planning/i],
  ['dev','개발','Build',/개발|구현|수정|추가|변경|적용|연결|개선|코딩|빌드|implement|develop|build|fix|updat/i],
  ['analysis','분석','Analysis',/분석|검토|확인|조사|파악|점검|탐색|비교|검사|찾고|analy|inspect|review|check|investigat/i],
  ['general','작업','Task',/./]
];
const phaseAction=new RegExp(smartPhases.slice(0,-1).map(p=>p[3].source).join('|'),'gi');
const phasePrefix=new RegExp('^\\[('+smartPhases.flatMap(p=>p.slice(1,3)).join('|')+')\\]\\s*','i');
function progressText(message) {
  return String(message||'').trim().replace(phasePrefix,'');
}
function progressPhase(message,percent) {
  if(percent===100)return ['done','완료','Done'];
  const text=String(message||'').trim();
  const tag=text.match(phasePrefix)?.[1].toLowerCase();
  if(tag)return smartPhases.find(([,ko,en])=>ko===tag||en.toLowerCase()===tag);
  // Older reports may quote a tag or mention a later plan.
  const report=text.replace(/‘[^’]*’|“[^”]*”|"[^"]*"|「[^」]*」/g,'');
  for(const clause of report.split(/[.!?。;,]\s*|[\r\n]+|(?:했고|했으며|완료 후|한 뒤)\s+/).reverse()){
    if(/겠습니다|할게요|할 예정|할 계획|예정입니다|\b(?:will|going to)\b/i.test(clause))continue;
    if(/경우와|경우를 구분|언급한 경우/.test(clause))continue;
    if(/분류됐|분류되|오인했|원인을 찾/.test(clause))return smartPhases.find(p=>p[0]==='analysis');
    const action=clause.match(phaseAction)?.at(-1);
    if(action)return smartPhases.find(p=>p[3].test(action));
  }
  return smartPhases.at(-1);
}
function phaseLabel(phase) {
  return document.documentElement.lang==='en'?phase[2]:phase[1];
}
function paintProgressTag(el,phase) {
  el.dataset.phase=phase[0];
  el.textContent=phaseLabel(phase);
}
// Requests are newest first. A late completion must not split overlapping work.
function progressGroups(recent) {
  const groups=[[]];
  for(const request of recent){
    const newer=groups.at(-1).at(-1);
    const closed=request.status==='done' && request.percent===100 ||
      progressDisplayStatus(request)==='answered' && request.endedAt!=null;
    if(newer && closed && !(request.endedAt>newer.startedAt)){
      if(groups.length===3)break;
      groups.push([]);
    }
    groups.at(-1).push(request);
  }
  return groups;
}
function progressTimeline(recent) {
  const entries=[];
  let order=0;
  for(const request of recent){
    const attempts=[request,...(request.previousAttempts||[]).slice().reverse()];
    for(const [index,r] of attempts.entries()){
      const run={order:order++,request:request.requestId,retry:index<attempts.length-1};
      for(const item of (r.history||[]).slice().reverse()){
        const phase=progressPhase(item.message,item.percent);
        entries.push({...item,run,phase,key:JSON.stringify([r.requestId||r.startedAt,item])});
      }
    }
  }
  entries.sort((a,b)=>b.at-a.at);
  const seen=new Set();
  for(const entry of entries.slice().reverse()){
    entry.first=!seen.has(entry.run);
    seen.add(entry.run);
  }
  entries.forEach((entry,i)=>{
    const before=entries[i+1];
    const lower=entry.percent!=null && before?.percent!=null && entry.percent<before.percent;
    if(before && entry.run!==before.run){
      entry.reason=entry.run.order>before.run.order?'이전 요청 추가 보고':
        !entry.first?'진행 중인 요청 계속':
        entry.run.retry && entry.run.request===before.run.request?'실패 후 재시도':'새 요청';
    }else if(lower)entry.reason='진행률 재산정';
    if(entry.reason)entry.divider=entry.reason+(lower?' · '+before.percent+'% → '+entry.percent+'%':'');
  });
  return entries;
}

window.createProgressView = host => {
  host.innerHTML = `<button class="ghost" type="button" aria-expanded="false" title="진행 기록">
    <strong></strong><span class="smart-value"></span><span class="smart-count"></span><time></time>${ICO.chevDown}</button>
    <div class="smart-meter" role="progressbar" aria-label="AI 작업 진행률"><i></i></div>
    <div class="smart-note" aria-live="polite"><span class="smart-tag"></span><span></span></div>
    <div class="smart-log" tabindex="0" role="region" aria-label="진행 기록" hidden>
      <div class="smart-picker" hidden><span>작업 선택</span><select aria-label="작업 선택"></select></div>
      <ol class="smart-steps"></ol><div class="smart-attempts"></div></div>`;
  const get = sel => $(sel,host);
  const button=get('button'), meter=get('.smart-meter'), note=get('.smart-note');
  const log=get('.smart-log'), list=get('ol'), picker=get('.smart-picker'), select=get('select');
  let key, data, row, choices, groups, currentItems;
  const clock = at => new Date(at).toTimeString().slice(0,8);
  function tick() {
    if (!row) return;
    const entry=row.history?.at(-1);
    if (row.status==='running' && entry && entry.at<=Date.now()-60000 && !note.dataset.stamp) {
      note.dataset.stamp=String(entry.at);
      const last=document.documentElement.lang==='en'?'Last report':'마지막 보고';
      note.lastChild.textContent=note.title=last+' '+clock(entry.at)+' · '+progressText(row.message);
    }
    const s = Math.max(0,Math.floor(((row.endedAt || Date.now())-row.startedAt)/1000));
    get('time').textContent = [Math.floor(s/3600),Math.floor(s/60)%60,s%60].slice(s>=3600?0:1)
      .map(n=>String(n).padStart(2,'0')).join(':');
  }
  function paintSteps(target,items) {
    if(!items.length){
      target.innerHTML='<li class="smart-empty">진행 기록이 없습니다.</li>';
      return;
    }
    const old=new Map(Array.from(target.children,li=>[li.entry,li]));
    for(const [index,entry] of items.entries()){
      const id=entry.key;
      let li=old.get(id);
      old.delete(id);
      if(!li){
        li=document.createElement('li');
        li.entry=id;
        li.innerHTML='<b></b><span class="smart-tag"></span><span></span><time></time>';
        li.firstChild.textContent=entry.percent==null?'—':entry.percent+'%';
        paintProgressTag(li.children[1],entry.phase);
        li.children[2].textContent=progressText(entry.message);
        li.lastChild.textContent=clock(entry.at);
      }
      let divider=li.querySelector('.smart-divider');
      if(entry.divider){
        if(!divider){
          divider=document.createElement('small');
          divider.className='smart-divider';
          li.append(divider);
        }
        if(divider.textContent!==entry.divider)divider.textContent=entry.divider;
      }else divider?.remove();
      if(target.children[index]!==li)target.insertBefore(li,target.children[index]||null);
    }
    for(const li of old.values())li.remove();
  }
  function paintAttempts(el,record){
    const attempts=record?.previousAttempts || [];
    const id=JSON.stringify(attempts.map(a=>[a.startedAt,a.status]));
    if(el.dataset.attempts===id)return;
    el.dataset.attempts=id;
    el.replaceChildren();
    if(!attempts.length)return;
    el.innerHTML='<details><summary></summary><ul></ul></details>';
    el.querySelector('summary').textContent='이전 시도 · '+attempts.length;
    for(const attempt of attempts){
      const li=document.createElement('li');
      li.textContent=clock(attempt.startedAt)+' · '+progressLabels[progressDisplayStatus(attempt)];
      el.querySelector('ul').append(li);
    }
  }
  function history() {
    const recent=groups.find((group,i)=>i && group[0].requestId===select.value) || groups[0];
    const items=log.hidden || recent===groups[0]?currentItems:progressTimeline(recent);
    get('.smart-count').textContent=items.length ? '기록 '+items.length : '진행 기록';
    if(log.hidden)return;
    window.HubEvidence?.attach(log,recent?.[0]);
    const options=groups.map((group,i)=>{
      const first=group.slice().reverse().find(r=>r.history?.length)?.history[0];
      const status=progressDisplayStatus(group[0]);
      const label=i?progressLabels[status]+' '+new Date(group[0].endedAt).toLocaleString(undefined,{
        month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'
      }):status==='answered'?progressLabels.answered:'현재 작업';
      return [label+(first?.message?' · '+progressText(first.message):''),i?group[0].requestId:''];
    });
    const signature=JSON.stringify(options);
    if(choices!==signature){
      choices=signature;
      select.replaceChildren(...options.map(([label,id])=>new Option(label,id)));
      select.value=recent===groups[0]?'':recent[0].requestId;
    }
    picker.hidden=groups.length<2;
    select.title=select.selectedOptions[0].text;
    paintSteps(list,items);
    paintAttempts(get('.smart-attempts'),{previousAttempts:recent.flatMap(r=>r.previousAttempts||[])});
  }
  select.onchange=()=>{history();log.scrollTop=0;};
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
    const before = host.hidden ? null : row;
    const prior = host.dataset.status;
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
    if (row && before?.requestId === row.requestId && window.hubSakuga?.enabled()) {
      const changed = prior !== status;
      const moved = number != null && meter.getAttribute('aria-valuenow') !== String(number);
      if (changed || moved) {
        const target = get(changed ? 'strong' : '.smart-value');
        target.getAnimations().find(a => a.id === 'smart-update')?.cancel();
        target.animate([{opacity:.52,translate:'0 2px'}, {opacity:1,translate:'0 0'}],
          {duration:220,easing:'ease-out',id:'smart-update'});
      }
      if (moved && !meter.hidden && (status === 'running' || status === 'done'))
        window.hubSakuga.meter(meter,number);
    }
    if (number==null) meter.removeAttribute('aria-valuenow');
    else meter.setAttribute('aria-valuenow',number);
    meter.firstChild.style.width=number==null?'':number+'%';
    const unknown = row?.agent==='cursor' && row.channel==='terminal' && status==='running' && number==null;
    groups=progressGroups(data.recent || []);
    currentItems=progressTimeline(groups[0]);
    const latest=currentItems[0];
    const previous=!row?.message && !unknown && ['sending','running'].includes(status)
      ? latest?.message : '';
    const message=row?.message || previous;
    const reason=previous?(row.previousAttempts?.length?'실패 후 재시도':'새 요청'):
      latest?.run.order===0 && latest.message===message?latest.reason:'';
    const prefix=reason?reason+' · ':'';
    note.lastChild.textContent = note.title = prefix+(previous?'직전 작업 · '+progressText(previous):progressText(message) || (unknown?'Cursor 응답을 식별할 수 없어 진행률을 확인 중입니다.':status==='running'?'AI가 작업 내용을 확인하고 있습니다.':label));
    note.firstChild.hidden=!message || status==='unverified';
    if(!note.firstChild.hidden)paintProgressTag(note.firstChild,progressPhase(message,number));
    delete note.dataset.stamp;
    note.hidden=!row || (!message && status!=='running');
    if(status==='unverified'){
      note.hidden=false;
      note.lastChild.textContent=note.title=({checks:'확인되지 않은 도구 실행이 있습니다. 실행 결과를 확인하세요.',
        reply:'최종 답변을 확인하지 못했습니다. 대화 기록을 확인하세요.'})[row.reason] || '대화와 검증 결과를 확인하세요.';
    }
    tick();

    const storage='ach-progress-history:'+data.key;
    if (key!==storage) {
      key=storage;
      select.value="";
      let open=false;
      try { open=localStorage.getItem(key)==='1'; } catch {}
      expand(open);
    } else history();
  }};
};
