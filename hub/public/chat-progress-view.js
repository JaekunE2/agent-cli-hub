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
function progressSummary(data,offline,planned) {
  const row=data.recent?.find(item=>item.requestId===data.currentId);
  const status=offline && !row?.endedAt ? 'reconnecting' : progressDisplayStatus(row);
  const label=status==='running' && row.confirming ? '응답 대기 중' : progressLabels[status] || '다음 요청부터 적용';
  return {row:status==='answered' ? {...row,percent:null,message:''} : row,status,label,estimate:progressEstimate(row,status,planned)};
}

// Replay this attempt only, so reopening a tab produces the same displayed time.
function progressEstimate(row, status, planned=[]) {
  const reports=row?.history;
  const last=reports?.at(-1);
  if(status!=='running' || !last || row.confirming || row.endedAt ||
     !Number.isInteger(last.percent) || last.percent!==row.percent || last.percent<=0 || last.percent>=100) return;
  let start=reports.length-1;
  while(start>0){
    const a=reports[start-1], b=reports[start];
    if(!Number.isInteger(a.percent) || a.percent>b.percent || a.at>=b.at ||
       a.at<row.startedAt || b.at-a.at>120000) break;
    start--;
  }
  const first=reports[start];
  if(last.at-first.at<90000 || last.percent<25) return;
  const required=new Set(planned);
  let phase, stage, shown, pending, advances=0;
  for(let i=start;i<reports.length;i++){
    const item=reports[i];
    const next=progressPhase(item.message,item.percent)[0];
    if(next!==phase){
      phase=next;
      stage=item;
      pending=null;
    }
    if(i===start || item.percent===reports[i-1].percent) continue;
    advances++;
    if(item.percent===stage.percent || item.at-stage.at<30000) continue;
    required.delete(phase);
    if(required.size || advances<2 || item.at-first.at<90000 || item.percent<25 ||
       phase==='analysis' || phase==='design') continue;
    const rate=from=>(item.at-from.at)/(item.percent-from.percent);
    const total=rate(first), recent=rate(stage);
    // A burst followed by a stall can have an apparently reasonable average.
    const latest=rate(reports[i-1]);
    if(!shown && Math.max(total,recent,latest)>2*Math.min(total,recent,latest)) continue;
    const finish=item.at+(100-item.percent)*(total+2*recent)/3;
    if(!shown){
      shown={finish,changedAt:item.at};
      continue;
    }
    const drift=finish-shown.finish;
    if(Math.abs(drift)<120000){ pending=null; continue; }
    if(!pending || Math.sign(drift)!==pending.direction){
      pending={direction:Math.sign(drift),at:item.at};
      continue;
    }
    if(item.at-pending.at<30000 || item.at-shown.changedAt<90000) continue;
    const change=Math.floor(finish/60000)-Math.floor(shown.finish/60000);
    shown={finish,changedAt:item.at,change};
    pending=null;
  }
  if(shown && shown.finish>last.at && phase!=='analysis' && phase!=='design') return {...shown,at:last.at};
}
// The first window is a rough pace estimate, never a measured completion time.
function progressWindow(row,status,recent=[]) {
  if(status!=='running' || !row || row.confirming || row.endedAt || !Number.isFinite(row.startedAt)) return;
  const start=row.startedAt;
  const samples=recent.filter(r=>r.status==='done' && r.agent===row.agent && r.channel===row.channel &&
    r.endedAt<=start && r.endedAt>r.startedAt && !r.previousAttempts?.length)
    .slice(0,7).map(r=>r.endedAt-r.startedAt).sort((a,b)=>a-b);
  let range;
  function project(at,left,source) {
    if(!(left>0 && Number.isFinite(left))) return;
    // Round outward to whole minutes. Keep a valid range through small changes.
    const from=Math.floor((at+left*.5)/60000)*60000;
    const finish=Math.ceil((at+left*1.5)/60000)*60000;
    if(range && at<range.finish && (at-range.changedAt<30000 ||
       (at+left>=range.from && at+left<=range.finish))) {
      range.at=at;
      return;
    }
    range={from,finish,at,changedAt:at,source};
  }
  if(samples.length) {
    const mid=(samples.length-1)/2;
    project(start,(samples[Math.floor(mid)]+samples[Math.ceil(mid)])/2,'history');
  }
  let base={at:start,percent:0}, prev=base;
  for(const item of row.history || []) {
    if(item.at<start || !Number.isFinite(item.at)) continue;
    if(item.at<prev.at || item.at-prev.at>120000 || !Number.isInteger(item.percent) ||
       item.percent<prev.percent || item.percent>=100) {
      range=undefined;
      base=prev={at:item.at,percent:item.percent ?? 0};
      continue;
    }
    if(item.percent>prev.percent && item.at>base.at){
      project(item.at,(item.at-base.at)*(100-item.percent)/(item.percent-base.percent),'pace');
    }
    if(item.at===base.at) base=item;
    prev=item;
  }
  return range;
}
function progressEtaText(estimate, now=Date.now()) {
  if(!estimate || now<estimate.at) return '';
  const en=document.documentElement.lang==='en';
  if(now-estimate.at>=120000 || estimate.finish<=now) return en?'Updating ETA':'시각 재산정 중';
  const end=new Date(estimate.finish), today=new Date(now);
  let day='';
  if(end.toDateString()!==today.toDateString()){
    today.setDate(today.getDate()+1);
    day=end.toDateString()===today.toDateString() ? (en?'Tomorrow ':'내일 ')
      : (end.getMonth()+1)+'/'+end.getDate()+' ';
  }
  if(estimate.from!=null){
    const from=new Date(estimate.from);
    const first=from.toTimeString().slice(0,5);
    const last=end.toTimeString().slice(0,5);
    const label=en?'ETA ':'예상 완료 ';
    if(estimate.from<Math.floor(now/60000)*60000)
      return label+(en?'by ':'')+day+last+(en?'':'까지');
    return label+(from.toDateString()===end.toDateString()?day+first+'~'+last:first+'~'+day+last);
  }
  const delta=estimate.change;
  const changed=delta && now-estimate.changedAt<60000;
  const shift=changed?' ('+(delta>0?'+':'−')+Math.abs(delta)+(en?'m)':'분)'):'';
  return (en?'ETA ':'예상 완료 ')+day+end.toTimeString().slice(0,5)+shift;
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
  if(el.dataset.phase!==phase[0]) el.dataset.phase=phase[0];
  setProgressText(el,phaseLabel(phase));
}
function setProgressText(el,text) {
  if(el.textContent!==text) el.textContent=text;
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

function progressAction(status,term) {
  const en=document.documentElement.lang==='en';
  if(status==='reconnecting') return en?'Checking connection. Task status unknown.':'연결 복구 후 작업 상태를 다시 확인합니다.';
  if(status==='approval') return en?'Review the permission request.':'요청한 권한을 확인하고 승인 여부를 선택하세요.';
  if(status==='waiting') return term?.responseKind==='selection'
    ? (en?'Choose an option to continue.':'항목을 선택하면 작업이 이어집니다.')
    : (en?'Reply to continue.':'질문에 답하면 작업이 이어집니다.');
  if(status==='sending' && term?.dispatchPending) return en?'Waiting for CLI startup.':'CLI가 시작되면 요청을 전달합니다.';
}
window.createProgressView = (host,readTerminal=()=>null) => {
  host.innerHTML = `<button class="ghost" type="button" aria-expanded="false" title="진행 기록">
    <strong></strong><span class="smart-value"></span><span class="smart-context"></span><span class="smart-count"></span><span class="smart-clock"><time></time><span class="smart-eta"></span></span>${ICO.chevDown}</button>
    <div class="smart-meter" role="progressbar" aria-label="AI 작업 진행률"><i></i></div>
    <div class="smart-note" aria-live="polite"><span class="smart-tag"></span><span></span></div>
    <div class="smart-log" tabindex="0" role="region" aria-label="진행 기록" hidden>
      <div class="smart-tools"><div class="smart-picker" hidden><span>작업 선택</span><select aria-label="작업 선택"></select></div></div>
      <div class="ums smart-activity"></div><ol class="smart-steps"></ol><div class="smart-attempts"></div></div>`;
  const get = sel => $(sel,host);
  const button=get('button'), meter=get('.smart-meter'), note=get('.smart-note');
  const log=get('.smart-log'), list=get('ol'), picker=get('.smart-picker'), select=get('select');
  const review=document.createElement('button');
  review.type='button';
  review.className='ghost btn-sm';
  review.dataset.smartReview='';
  review.textContent=document.documentElement.lang==='en'?'Review':'확인하기';
  review.onclick=()=>{
    const parent=host.parentElement;
    const target=parent.querySelector('[data-prompt-card] button:not(:disabled)') || parent.querySelector('[data-chat-prompt],.xterm-helper-textarea');
    if(!target) return toast('연결된 터미널에서 요청을 확인하세요.');
    target.scrollIntoView({block:'nearest'});
    target.focus({preventScroll:true});
  };
  const eta=get('.smart-eta'), elapsed=get('time'), context=get('.smart-context');
  let planned=[], estimate, key, data, row, choices, groups, currentItems;
  const clock = at => new Date(at).toTimeString().slice(0,8);
  const activity=get('.smart-activity');
  function outputAt(record){
    const at=readTerminal()?.lastOutputAt;
    return at>=record.startedAt && at<=(record.endedAt || Date.now()) ? at : 0;
  }
  function paintActivity(record){
    const parts=[];
    const en=document.documentElement.lang==='en';
    if(record && record.requestId===row?.requestId && !record.endedAt){
      const report=record.history?.at(-1)?.at;
      const output=outputAt(record);
      const {plan,contextPct,testing,checks}=record.activity || {};
      if(report) parts.push((en?'Reported ':'진행 보고 ')+clock(report));
      if(output) {
        const seconds=Math.floor((Date.now()-output)/1000);
        parts.push((en?'Terminal output ':'터미널 출력 ')+(seconds<60?seconds+(en?'s ago':'초 전'):clock(output)));
      }
      if(!report && !output && record.deliveredAt) parts.push('CLI 전달 '+clock(record.deliveredAt));
      const parent=host.parentElement;
      const live=parent?.querySelector('[data-live-action]')?.textContent?.trim();
      const parallel=parent?.closest('#view')?.querySelector('.subagent-jump:not([hidden])')?.dataset.count;
      if(live && live!==record.message) parts.push(live.slice(0,70));
      if(plan) parts.push('계획 '+plan.done+'/'+plan.total+' 완료');
      if(parallel) parts.push('에이전트 '+parallel+'개 실행 중');
      if(testing) parts.push('검증 명령 '+testing+'개 진행 중');
      if(checks?.length) parts.push(window.smartCheckSummary?.(checks));
      if(contextPct!=null) parts.push('컨텍스트 약 '+contextPct+'%');
      if(host.dataset.status==='running') parts.push(!estimate?'예상 시각 산정 중':
        estimate.finish<=Date.now()?'예상 시각 경과':Date.now()-estimate.at>=120000?'예상 시각 재산정 중':
        estimate.source==='history'?'최근 완료 시간 기준 예상 범위':
        estimate.source==='pace'?'현재 진행 속도 기준 예상 범위':
        estimate.change && Date.now()-estimate.changedAt<90000?'예상 시각 조정됨':'예상 시각 안정적');
      if(record.previousAttempts?.length) parts.push((en?'Attempt ':'시도 ')+(record.previousAttempts.length+1));
    }
    const text=parts.join(' · ');
    if(activity.textContent!==text) activity.textContent=text;
  }
  log.refreshEtaPlan=()=>{
    if(!row || host.dataset.status!=='running') return;
    const next=window.HubEvidence.plannedPhases(log,row.requestId);
    if(next.join()===planned.join()) return;
    planned=next;
    estimate=progressEstimate(row,'running',planned) || progressWindow(row,'running',data.recent);
    tick();
  };
  function tick(noteText) {
    if (!row) {
      if(context.textContent) context.textContent='';
      if(eta.textContent) eta.textContent='';
      return;
    }
    const entry=row.history?.at(-1);
    const last=entry?.at || row.startedAt;
    if(host.dataset.status==='running' && !row.confirming && Date.now()-last>=60000){
      const output=outputAt(row);
      const active=output>last && Date.now()-output<60000;
      const en=document.documentElement.lang==='en';
      const stale=Date.now()-Math.max(output,last)>=120000;
      const stamp=stale ? (en?'No recent activity':'최근 활동 미확인') : active ? (en?'Recent terminal output':'최근 터미널 출력 있음')
        : (en?'Last report ':'마지막 보고 ')+clock(last);
      const text=entry ? stamp+' · '+progressText(row.message)
        : active || stale ? stamp : (en?'Waiting for first report':'첫 진행 보고를 기다리고 있습니다.');
      noteText=text;
    }
    if(noteText!=null && note.title!==noteText) note.lastChild.textContent=note.title=noteText;
    if(!log.hidden && !select.value) paintActivity(row);
    const wait=['waiting','approval'].includes(host.dataset.status) && row.waitingSince;
    const s = Math.max(0,Math.floor(((row.endedAt || Date.now())-(wait||row.startedAt))/1000));
    const duration = [Math.floor(s/3600),Math.floor(s/60)%60,s%60].slice(s>=3600?0:1)
      .map(n=>String(n).padStart(2,'0')).join(':');
    const time=wait ? duration+(document.documentElement.lang==='en'?' waiting':' 대기') : duration;
    if(elapsed.textContent!==time) elapsed.textContent=time;
    const en=document.documentElement.lang==='en';
    const running=host.dataset.status==='running';
    const pct=row.activity?.contextPct;
    const usage=Number.isFinite(pct) ? (en?'Context ':'컨텍스트 ')+pct+'%'
      : running && row.agent==='codex' ? (en?'Context —':'컨텍스트 —') : '';
    if(context.textContent!==usage) context.textContent=usage;
    const pending=entry ? (en?'Estimating ETA':'예상 완료 산정 중')
      : (en?'ETA pending first report':'예상 완료 · 첫 보고 대기');
    const finish=progressEtaText(estimate) || (running && !row.confirming ? pending : '');
    if(eta.textContent!==finish) eta.textContent=finish;
  }
  function paintSteps(target,items) {
    if(!items.length){
      if(!target.querySelector('.smart-empty')) target.innerHTML='<li class="smart-empty">진행 기록이 없습니다.</li>';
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
    setProgressText(get('.smart-count'),items.length ? '기록 '+items.length : '진행 기록');
    if(log.hidden)return;
    paintActivity(recent?.[0]);
    window.HubEvidence?.attach(log,recent?.[0]);
    const compact=matchMedia('(max-width:760px)').matches;
    const options=groups.map((group,i)=>{
      const first=group.slice().reverse().find(r=>r.history?.length)?.history[0];
      const status=progressDisplayStatus(group[0]);
      const label=i?progressLabels[status]+' '+new Date(group[0].endedAt).toLocaleString(undefined,{
        month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'
      }):status==='answered'?progressLabels.answered:'현재 작업';
      const short=compact && !i ? '' : first?.message ? progressText(first.message) : '';
      return [label+(short?' · '+(compact ? short.slice(0,22)+(short.length>22?'…':'') : short):''),i?group[0].requestId:''];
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
    planned=window.HubEvidence?.plannedPhases?.(log,data.currentId) || [];
    const summary=progressSummary(data,offline,planned);
    const {status,label}=summary;
    row=summary.row;
    estimate=summary.estimate || progressWindow(row,status,data.recent);
    const number=row?.percent;
    if(prior!==(status || 'idle')) host.dataset.status=status || 'idle';
    setProgressText(get('strong'),label);
    setProgressText(get('.smart-value'),number==null?'':'AI 추정 '+number+'%');
    elapsed.hidden=!row;
    meter.hidden=!row || status==='no-report' || status==='answered';
    const moved = meter.getAttribute('aria-valuenow') !== (number==null ? null : String(number));
    if (row && before?.requestId === row.requestId && window.hubSakuga?.enabled()) {
      const changed = prior !== status;
      if (changed || moved) {
        const target = get(changed ? 'strong' : '.smart-value');
        target.getAnimations().find(a => a.id === 'smart-update')?.cancel();
        target.animate([{opacity:.52,translate:'0 2px'}, {opacity:1,translate:'0 0'}],
          {duration:220,easing:'ease-out',id:'smart-update'});
      }
      if (moved && number!=null && !meter.hidden && (status === 'running' || status === 'done'))
        window.hubSakuga.meter(meter,number);
    }
    if (moved) {
      if (number==null) meter.removeAttribute('aria-valuenow');
      else meter.setAttribute('aria-valuenow',number);
      meter.firstChild.style.width=number==null?'':number+'%';
      if (number!=null && status==='running' && prior===status) {
        const shine=meter.firstChild.getAnimations({subtree:true}).find(a=>a.animationName==='smart-shimmer');
        if (shine?.playState==='finished') shine.play();
      }
    }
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
    let noteText=prefix+(previous?'직전 작업 · '+progressText(previous):progressText(message) || (unknown?'Cursor 응답을 식별할 수 없어 진행률을 확인 중입니다.':status==='running'?'AI가 작업 내용을 확인하고 있습니다.':label));
    note.firstChild.hidden=!message || status==='unverified';
    if(!note.firstChild.hidden)paintProgressTag(note.firstChild,progressPhase(message,number));
    note.hidden=!row || (!message && status!=='running');
    const action=progressAction(status,readTerminal());
    if(['waiting','approval'].includes(status)) {
      if(!review.isConnected) note.lastChild.before(review);
    } else review.remove();
    if(action){
      note.hidden=false;
      note.firstChild.hidden=true;
      const question=!review.isConnected ? '' : host.parentElement?.querySelector('[data-prompt-card] .chat-prompt-q')?.textContent?.trim();
      noteText=question || action;
    }
    if(status==='unverified'){
      note.hidden=false;
      noteText=({checks:'확인되지 않은 도구 실행이 있습니다. 실행 결과를 확인하세요.',
        reply:'최종 답변을 확인하지 못했습니다. 대화 기록을 확인하세요.'})[row.reason] || '대화와 검증 결과를 확인하세요.';
    }
    tick(noteText);

    const storage=(matchMedia('(max-width:760px)').matches?'ach-mobile-history:':'ach-progress-history:')+data.key;
    if (key!==storage) {
      key=storage;
      select.value="";
      let open=false;
      try { open=localStorage.getItem(key)==='1'; } catch {}
      expand(open);
    } else history();
  }};
};
