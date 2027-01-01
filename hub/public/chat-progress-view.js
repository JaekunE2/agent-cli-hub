'use strict';

const progressLabels = {
    sending:'요청 전송 중',running:'작업 진행률',approval:'사용자 승인 대기',waiting:'사용자 답변 대기',
    reconnecting:'연결 복구 중',failed:'작업 실패',stopped:'작업 중단',done:'작업 완료',
    continuing:'다음 회차 대기',paused:'목표 일시정지',blocked:'목표 진행 보류',
    answered:'응답 완료',unverified:'완료 확인 필요','no-report':'진행률 정보 없음',
};
// A final reply can end the turn without certifying 100% task completion.
function progressDisplayStatus(row) {
  if(isGoalRound(row)){
    if(row.continuing)return 'continuing';
    if(row.status==='stopped' && ['paused','blocked'].includes(row.reason))return row.reason;
  }
  return row?.status==='unverified' && row.reason==='report' ? 'answered' : row?.status;
}
function progressSummary(data,offline,planned,estimateFor=progressEstimate) {
  const row=data.recent?.find(item=>item.requestId===data.currentId);
  const measured=progressDisplayStatus(row);
  const status=offline && (!row?.endedAt || measured==='continuing') ? 'reconnecting' : measured;
  const label=status==='running' && row.confirming ? '응답 대기 중' : progressLabels[status] || '다음 요청부터 적용';
  return {row:status==='answered' ? {...row,percent:null,message:''} : row,status,measured,label,estimate:estimateFor(row,status,planned)};
}

// Compress completed waits onto the working timeline, keeping the last wall clock time.
function progressWorkingRow(row) {
  if(!row?.waits?.length)return row;
  const end=row.endedAt??Date.now();
  const waits=[...row.waits].sort((a,b)=>a.start-b.start);
  function adjust(at){
    let until=at,shift=0;
    for(const w of waits){
      const to=Math.min(end,w.end);
      shift+=Math.max(0,to-Math.max(until,w.start));
      until=Math.max(until,to);
    }
    return at+shift;
  }
  return {...row,startedAt:adjust(row.startedAt),history:row.history?.map(h=>({...h,at:adjust(h.at)}))};
}

// Replay this attempt only, so reopening a tab produces the same displayed time.
function progressEstimate(row, status, planned=[]) {
  if(status!=='running')return;
  row=progressWorkingRow(row);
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
function previousWorkTimes(row,goal,recent,archived){
  const candidates=recent.filter(r=>r.status==='done' && !r.previousAttempts?.length && !r.partialWaits)
    .map(r=>({...r,waitMs:r.waits?progressWorkingRow(r).startedAt-r.startedAt:undefined,
      phase:r.history?.[0]?.message?.match(/^\[([\w-]+)\]/)?.[1].toLowerCase()}))
    .concat(archived).filter(r=>r.agent===row.agent && r.channel===(goal?'terminal':row.channel) &&
      r.endedAt<=row.startedAt && r.endedAt-r.startedAt>(r.waitMs??0))
    .sort((a,b)=>b.endedAt-a.endedAt);
  const measured=candidates.filter(r=>Number.isFinite(r.waitMs));
  const phase=row.history?.[0]?.message?.match(/^\[([\w-]+)\]/)?.[1].toLowerCase();
  const similar=measured.filter(r=>phase && r.phase===phase);
  const samples=(similar.length>=3?similar:measured.length?measured:candidates)
    .slice(0,7).map(r=>r.endedAt-r.startedAt-(r.waitMs??0)).sort((a,b)=>a-b);
  return {samples,measured:measured.length>0};
}
function progressWindow(row,status,recent=[],archived=[]) {
  const held=isGoalRound(row) && ['continuing','paused','blocked'].includes(status);
  if(!held && (status!=='running' || row?.endedAt) || !row || row.confirming || !Number.isFinite(row.startedAt)) return;
  const goal=isGoalRound(row);
  const rounds=goal && row.roundTimes?.filter(ms=>Number.isFinite(ms)&&ms>0).slice(-7);
  // A single round shorter than the tool update interval is too noisy to use.
  const useRounds=rounds?.length>=2 || rounds?.[0]>=10000;
  const {samples,measured}=useRounds ? {samples:rounds.sort((a,b)=>a-b)} : previousWorkTimes(row,goal,recent,archived);
  row=progressWorkingRow(row);
  const start=row.startedAt;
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
  if(goal && !useRounds && samples.length<2)return;
  if(samples.length) {
    const mid=(samples.length-1)/2;
    const typicalMs=(samples[Math.floor(mid)]+samples[Math.ceil(mid)])/2;
    project(start,typicalMs,'history');
    if(goal)return range && {...range,source:'reference',rounds:useRounds,sampleCount:samples.length,typicalMs};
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
  if(range?.source==='history'){
    range.sampleCount=samples.length;
    range.lowConfidence=!measured || samples.length<3 || samples.at(-1)>samples[0]*3;
  }
  return range;
}
function isGoalRound(row){
  return row?.channel==='goal' || (row?.channel==='terminal' && row.iteration>0);
}
function goalObservation(row){
  const calls=row.pageActivity || row;
  return calls.activityAt || calls.bins?.at(-1)?.at || row.history?.at(-1)?.at;
}
function smartReading(row,status,reference){
  const reading=progressReading(row,status,reference);
  if(!row?.iteration || !['goal','terminal'].includes(row.channel))return reading;
  const en=globalThis.document?.documentElement?.lang==='en';
  const round=en?'Run '+row.iteration:row.iteration+'회차';
  const label=reading.label.replace('시간 추정 ',en?'Est. ':'추정 ');
  return {...reading,label:label?round+' · '+label:round};
}
function progressReading(row,status,reference){
  const goal=isGoalRound(row);
  if(goal && status==='done')return {number:100,label:'100%'};
  const held=goal && ['continuing','paused','blocked'].includes(status);
  // A status-only report in the same Goal run must not erase measured progress.
  if(goal && (held || status==='running') && row.percent==null){
    const last=row.history?.findLast(r=>Number.isInteger(r.percent) && r.percent>=0 && r.percent<100);
    if(last)return {number:last.percent,label:(globalThis.document?.documentElement?.lang==='en'?'Last report ':'최근 보고 ')+last.percent+'%'};
  }
  if(Number.isInteger(row?.percent) && row.percent>=0 && row.percent<=100)return {number:row.percent,label:'AI 추정 '+row.percent+'%'};
  const plan=row?.steps||row?.activity?.plan;
  if((held || status==='running') && !row?.confirming && plan?.total>0 && plan.done>=0 && plan.done<=plan.total){
    const number=Math.floor(100*plan.done/plan.total);
    return {number,label:'계획 '+plan.done+'/'+plan.total+' · '+number+'%',plan};
  }
  if(status==='running' && row && !row.confirming && !row.endedAt){
    const count=row.history?.length;
    const en=globalThis.document?.documentElement?.lang==='en';
    // A report with "?" records activity, not a fraction of the whole task.
    if(count && row.history.at(-1).percent===null){
      const total=count===100?'100+':String(count);
      const phase=progressPhase(row.message);
      return {number:null,activity:true,label:en?total+(count===1?' report':' reports'):'보고 '+total+'건',
        title:en?phase[2]+' in progress':phase[1]+' 진행 중'};
    }
  }
  if(goal && !row.confirming && (held || status==='running' && !row.endedAt)){
    // Only advance on a new observation. Never synthesize a numeric % from timestamps alone.
    const at=goalObservation(row);
    if(row.iteration && status==='running' && !at && !(row.pageActivity?.tools ?? row.tools))
      return {number:0,label:globalThis.document?.documentElement?.lang==='en'?'Started 0%':'시작 0%',starting:true};
    const elapsed=at-row.startedAt;
    const tools=row.pageActivity?.tools ?? row.tools;
    if(reference?.source==='reference' && reference.typicalMs>0 && Number.isFinite(elapsed) && elapsed>0){
      const seconds=Math.round(reference.typicalMs/1000);
      const duration=Math.floor(seconds/60)+'분 '+seconds%60+'초';
      const basis=(reference.rounds?'최근 '+reference.sampleCount+'회차':'최근 완료 '+reference.sampleCount+'건')+'의 소요 시간 중앙값('+duration+') 기준 참고 정보';
      const number=Math.min(95,Math.round(100*elapsed/(elapsed+reference.typicalMs)));
      return {number,label:'시간 추정 '+number+'%',basis};
    }
    if(tools>0)return {number:null,label:globalThis.document?.documentElement?.lang==='en'?tools+' calls':'도구 '+tools+'회'};
    if(held)return {number:null,activity:true,label:''};
    return {number:null,label:'산정 중'};
  }
  return {number:null,label:''};
}

// Hold a valid forecast. Recalculate after a gap only on fresh work evidence.
function liveProgressEstimate(row,estimate,output,now=Date.now()){
  if(!row || row.confirming || row.endedAt || row.status!=='running')return;
  const {number,plan}=smartReading(row,'running');
  const report=row.history?.at(-1)?.at || row.startedAt;
  const latest=Math.max(report,output||0,row.activityAt||0,plan?.at||0);
  if(estimate && !plan && estimate.finish>now){
    if(now-estimate.at<120000 || now-latest>=60000)return estimate;
    return {...estimate,at:latest};
  }
  if(!(number>0 && number<100) || now-latest>=60000 || latest>now)return estimate;
  // Delay estimates are bucketed so terminal output cannot change the clock every second.
  const base=plan?.at||report;
  const start=progressWorkingRow(row).startedAt;
  if(base===row.startedAt && !plan)return estimate;
  let anchor=base;
  if(anchor-start<30000){
    if(!plan || now-start<60000)return estimate;
    anchor=start+60000;
  }
  function projection(at){
    const left=(at-start)*(100-number)/number;
    return {at:latest,source:plan?'plan':'pace',from:Math.floor((at+left*.5)/60000)*60000,
      finish:Math.ceil((at+left*1.5)/60000)*60000};
  }
  const initial=projection(anchor);
  if(initial.finish>now)return initial;
  // After an overrun hold the adjusted range for at least two minutes.
  const interval=Math.max(120000,Math.ceil((initial.finish-start)/240000)*60000);
  const overrun=initial.finish+Math.floor((now-initial.finish)/interval)*interval;
  if(latest<overrun)return estimate;
  const next=projection(overrun);
  return {...next,finish:Math.max(next.finish,overrun+interval)};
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
  // A timer tick needs no child list mutation or structural selector invalidation.
  const first=el.firstChild;
  const target=first?.nodeType===3 && !first.nextSibling ? first : el;
  if(target.textContent!==text) target.textContent=text;
}
// Requests are newest first. A late completion must not split overlapping work.
function progressGroups(recent) {
  const groups=[[]];
  for(const request of recent){
    const newer=groups.at(-1).at(-1);
    const closed=request.status==='done' && request.percent===100 ||
      progressDisplayStatus(request)==='answered' && request.endedAt!=null;
    const steered=newer && request.agent==='codex' && newer.agent==='codex' &&
      request.status==='answered' && request.endedAt===newer.startedAt &&
      (request.steeredAt===newer.startedAt || request.steeredAt===undefined && request.percent!==100);
    if(newer && (newer.channel==='goal' || request.channel==='goal' || closed && !steered && !(request.endedAt>newer.startedAt))){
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
      const activity=r.channel==='goal' && !r.history?.length;
      const rows=activity ? [{at:r.startedAt,activity:true,message:'목표 작업 시작'},
        ...(r.bins||[]).map(bin=>({at:bin.at || r.startedAt+bin.minute*60000,activity:true,
          message:(bin.minute+1)+'분째 · 도구 '+bin.count+'회 호출'}))] : r.history||[];
      for(const item of rows.slice().reverse()){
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
        entry.run.retry && entry.run.request===before.run.request?'실패 후 재시도':'추가 요청';
    }else if(lower)entry.reason='진행률 재산정';
    if(entry.reason)entry.divider=entry.reason+(lower && entry.reason==='추가 요청'?' · 진행률 재산정':'')+(lower?' · '+before.percent+'% → '+entry.percent+'%':'');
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
    <div class="smart-tool-chart" role="img" hidden><span>분당 도구 활동</span><i></i><span></span></div>
    <div class="smart-note" aria-live="polite"><span class="smart-tag"></span><span></span></div>
    <div class="smart-log" tabindex="0" role="region" aria-label="진행 기록" hidden>
      <div class="smart-tools"><div class="smart-picker" hidden><span>작업 선택</span><select aria-label="작업 선택"></select></div></div>
      <div class="ums smart-activity"></div><ol class="smart-steps"></ol><div class="smart-attempts"></div></div>`;
  const get = sel => $(sel,host);
  const button=get('button'), meter=get('.smart-meter'), chart=get('.smart-tool-chart'), note=get('.smart-note');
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
  let planned=[], estimate, reading, key, data, row, choices, groups;
  let currentTimeline, olderTimeline, displayedSteps, projection;
  // Snapshots replace the record even when only tool activity or usage changed.
  // Limit reuse to this panel's current and selected histories.
  function timelineFor(group, previous) {
    const fields=r=>[r.requestId,r.startedAt,r.history,
      r.channel==='goal' && !r.history?.length ? r.bins || [] : null];
    const stamp=JSON.stringify(group.map(r=>[fields(r),r.previousAttempts?.map(fields)]));
    if(previous?.stamp===stamp)return previous;
    return {stamp, items:progressTimeline(group)};
  }
  function estimateFor(record,status,plan){
    if(status!=='running' || !record?.history?.length || record.confirming || record.endedAt)return;
    // Waits can still advance with the wall clock. Keep the live ETA calculation independent.
    if(record.waits?.length)return progressEstimate(record,status,plan);
    const stamp=JSON.stringify([record.requestId,record.startedAt,record.percent,record.history,plan]);
    if(projection?.stamp!==stamp)projection={stamp,value:progressEstimate(record,status,plan)};
    return projection.value;
  }
  const clock = at => new Date(at).toTimeString().slice(0,8);
  const activity=get('.smart-activity');
  function outputAt(record){
    const at=Math.max(record.activityAt||0,readTerminal()?.lastOutputAt||0);
    return at>=record.startedAt && at<=(record.endedAt || Date.now()) ? at : 0;
  }
  function paintActivity(record,forecast=liveProgressEstimate(row,estimate,row?outputAt(row):0)){
    const parts=[];
    const en=document.documentElement.lang==='en';
    if(record && record.requestId===row?.requestId && !record.endedAt){
      const report=record.history?.at(-1)?.at;
      const output=outputAt(record);
      const {plan,contextPct,testing,checks}=record.activity || {};
      if(report && !record.history.at(-1).activity) parts.push((en?'Reported ':'진행 보고 ')+clock(report));
      if(output) {
        const seconds=Math.floor((Date.now()-output)/1000);
        parts.push((en?'Terminal output ':'터미널 출력 ')+(seconds<60?seconds+(en?'s ago':'초 전'):clock(output)));
      }
      if(!report && !output && record.deliveredAt) parts.push('CLI 전달 '+clock(record.deliveredAt));
      const parent=host.parentElement;
      const live=parent?.querySelector('[data-live-action]')?.textContent?.trim();
      const parallel=parent?.closest('#view')?.querySelector('.subagent-jump:not([hidden])')?.dataset;
      if(live && live!==record.message) parts.push(live.slice(0,70));
      if(plan) parts.push('계획 '+plan.done+'/'+plan.total+' 완료');
      if(+parallel?.count) parts.push('에이전트 '+parallel.count+'개 실행 중');
      if(+parallel?.waiting) parts.push('에이전트 '+parallel.waiting+'개 대기 중');
      if(testing) parts.push('검증 명령 '+testing+'개 진행 중');
      if(checks?.length) parts.push(window.smartCheckSummary?.(checks));
      if(contextPct!=null) parts.push('컨텍스트 약 '+contextPct+'%');
      if(reading.basis)parts.push(reading.basis);
      const estimate=forecast?.source==='reference' && forecast.finish<=Date.now()?null:forecast;
      if(host.dataset.status==='running' && !reading.activity) parts.push(!estimate?(record.channel==='goal'?'계획 또는 진행 보고 대기':'예상 시각 산정 중'):
        estimate.finish<=Date.now()?'예상 시각 경과':Date.now()-estimate.at>=120000?'예상 시각 재산정 중':
        estimate.source==='reference'?'최근 CLI 작업 '+estimate.sampleCount+'건 기준 · 참고용':
        estimate.source==='plan'?'계획 완료 단계 기준':
        estimate.source==='history'?`최근 완료 ${estimate.sampleCount}건 기준${estimate.lowConfidence?' · 참고용':''}`:
        estimate.source==='pace'?'현재 진행 속도 기준 예상 범위':
        estimate.change && Date.now()-estimate.changedAt<90000?'예상 시각 조정됨':'예상 시각 안정적');
      if(record.previousAttempts?.length) parts.push((en?'Attempt ':'시도 ')+(record.previousAttempts.length+1));
    }
    const text=parts.join(' · ');
    setProgressText(activity,text);
  }
  log.refreshEtaPlan=()=>{
    if(!row || host.dataset.status!=='running') return;
    const next=window.HubEvidence.plannedPhases(log,row.requestId);
    if(next.join()===planned.join()) return;
    planned=next;
    estimate=estimateFor(row,'running',planned) || progressWindow(row,'running',data.recent,data.timings);
    tick();
  };
  function tick(noteText) {
    if (!row) {
      setProgressText(context,'');
      setProgressText(eta,'');
      return;
    }
    const entry=row.history?.at(-1);
    const last=entry?.at || row.startedAt;
    let noteTitle;
    if(host.dataset.status==='running' && reading.basis){
      const activityAt=goalObservation(row);
      const stale=Date.now()-Math.max(activityAt||0,outputAt(row),last)>=120000;
      const basisNote=(estimate?.rounds?'최근 '+estimate.sampleCount+'회차':'최근 완료 '+estimate.sampleCount+'건')+' 기준 · '+(stale?'최근 활동 미확인':'마지막 도구 활동 '+clock(activityAt));
      const msg=progressText(row.message);
      if(msg && msg!=='Codex 목표 작업 진행 중'){
        noteTitle=basisNote;
        noteText=msg;
      }else{
        noteText=basisNote;
      }
    }else if(host.dataset.status==='running' && !entry && reading.plan){
      noteText='계획 '+reading.plan.total+'단계 중 '+reading.plan.done+'단계 완료';
    }else if(host.dataset.status==='running' && !row.confirming && Date.now()-last>=60000){
      const output=outputAt(row);
      const active=output>last && Date.now()-output<60000;
      const en=document.documentElement.lang==='en';
      const stale=Date.now()-Math.max(output,last)>=120000;
      const stamp=stale ? (en?'No recent activity':'최근 활동 미확인') : active ? (en?'Recent terminal output':'최근 터미널 출력 있음')
        : (en?'Last report ':'마지막 보고 ')+clock(last);
      const text=entry ? stamp+' · '+progressText(row.message)
        : active || stale || reading.number!=null ? stamp : (en?'Waiting for first report':'첫 진행 보고를 기다리고 있습니다.');
      noteText=text;
    }
    const title=noteTitle ?? noteText;
    if(noteText!=null && note.lastChild.textContent!==noteText) note.lastChild.textContent=noteText;
    if(title!=null && note.title!==title) note.title=title;
    const wait=['waiting','approval'].includes(host.dataset.status) && row.waitingSince;
    const s = Math.max(0,Math.floor(((row.endedAt || Date.now())-(wait||row.startedAt))/1000));
    const duration = [Math.floor(s/3600),Math.floor(s/60)%60,s%60].slice(s>=3600?0:1)
      .map(n=>String(n).padStart(2,'0')).join(':');
    const time=wait ? duration+(document.documentElement.lang==='en'?' waiting':' 대기') : duration;
    setProgressText(elapsed,time);
    const en=document.documentElement.lang==='en';
    const running=host.dataset.status==='running';
    const pct=row.activity?.contextPct;
    const usage=Number.isFinite(pct) ? (en?'Context ':'컨텍스트 ')+pct+'%'
      : running && row.agent==='codex' ? (en?'Context —':'컨텍스트 —') : '';
    setProgressText(context,usage);
    const pending=entry ? (en?'Estimating ETA':'예상 완료 산정 중')
      : (en?'ETA pending first report':'예상 완료 · 첫 보고 대기');
    const live=running && !reading.activity?liveProgressEstimate(row,estimate,outputAt(row)):null;
    if(!log.hidden && !select.value)paintActivity(row,live);
    const goal=row.channel==='goal';
    const fallback=goal||reading.activity?(en?'ETA unknown':'완료 시각 미정'):pending;
    let finish=progressEtaText(live);
    if(live?.source==='reference'){
      finish=live.finish<=Date.now()?'':finish.replace('예상 완료 ','완료 참고 ').replace('ETA ','Typical ');
    }
    if(!finish && running && !row.confirming)finish=fallback;
    const activityTime=Math.max(row.history?.at(-1)?.at||row.startedAt||0,outputAt(row)||0,row.activityAt||0,row.plan?.at||0);
    const quiet=running && !row.confirming && activityTime>0 && Date.now()-activityTime>=300000;
    const hint=quiet?(en?'No activity for 5 min':'5분 이상 활동 없음')
      :live?.lowConfidence?(en?'Limited ETA data':'예상 근거 부족'):'';
    if(eta.title!==hint)eta.title=hint;
    if(quiet)finish=hint;
    setProgressText(eta,finish);
  }
  function paintSteps(target,items) {
    if(items===displayedSteps)return;
    displayedSteps=items;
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
        li.firstChild.textContent=entry.percent==null?(entry.activity?'':'—'):entry.percent+'%';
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
    const showChart=!!chart.dataset.bins && (row.channel==='goal' || (reading.activity && log.hidden) || (!log.hidden && recent===groups[0]));
    if(chart.hidden===showChart)chart.hidden=!showChart;
    const past=!log.hidden && recent!==groups[0];
    if(past)olderTimeline=timelineFor(recent,olderTimeline);
    else if(!log.hidden && !currentTimeline)currentTimeline=timelineFor(recent);
    const items=(past?olderTimeline:currentTimeline)?.items;
    const count=items?.length ?? 1+(row.bins?.length||0);
    setProgressText(get('.smart-count'),reading.activity && !select.value ? '' : count ? '기록 '+count : '진행 기록');
    if(log.hidden)return;
    const selected = recent===groups[0] && row ? row : recent?.[0];
    log.smartRecent=data.recent;
    log.readSmartTerm=readTerminal;
    paintActivity(selected);
    window.HubEvidence?.attach(log,selected);
    const compact=matchMedia('(max-width:760px)').matches;
    const options=groups.map((group,i)=>{
      const first=group.slice().reverse().find(r=>r.history?.length)?.history[0];
      const status=progressDisplayStatus(!i && row ? row : group[0]);
      const label=i?progressLabels[status]+' '+new Date(group[0].endedAt).toLocaleString(undefined,{
        month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'
      }):status==='answered'?progressLabels.answered:'현재 작업';
      const short=compact && !i ? '' : first?.message ? progressText(first.message) : '';
      const limit=compact?22:48;
      const chars=Array.from(short);
      return [label+(short?' · '+chars.slice(0,limit).join('')+(chars.length>limit?'…':''):''),i?group[0].requestId:''];
    });
    const signature=JSON.stringify(options);
    if(choices!==signature){
      choices=signature;
      select.replaceChildren(...options.map(([label,id])=>new Option(label,id)));
      select.value=recent===groups[0]?'':recent[0].requestId;
    }
    if(picker.hidden!==(groups.length<2))picker.hidden=groups.length<2;
    const title=select.selectedOptions[0].text;
    if(select.title!==title)select.title=title;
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
    const summary=progressSummary(data,offline,planned,estimateFor);
    const {status,measured,label}=summary;
    row=summary.row;
    if (row && row.percent==null && measured==='running' && row.requestId===data.recent?.[0]?.requestId) {
      const last=progressGroups(data.recent)[0].find(r=>r.status==='answered' && Number.isFinite(r.percent));
      if(last) row={...row,percent:last.percent,message:'추가 요청 반영 중 · 진행률 재산정 대기'};
    }
    // Keep the last measured progress while reconnecting. The clock hides the ETA.
    estimate=summary.estimate || progressWindow(row,measured,data.recent,data.timings);
    reading=smartReading(row,measured,estimate);
    const {number}=reading;
    const calls=row?.pageActivity || row;
    const bins=(measured==='running' || measured==='continuing') && calls?.bins;
    if(bins?.length){
      const max=Math.max(...bins.map(b=>b.count));
      const start=Math.max(0,bins.at(-1).minute-23);
      const total=(calls.partialTools?'최근 ':'총 ')+calls.tools+'회';
      const signature=JSON.stringify([row.requestId,total,bins]);
      if(chart.dataset.bins!==signature){
        chart.dataset.bins=signature;
        chart.title='분당 도구 호출 · 최근 '+(bins.at(-1).minute-start+1)+'분 · '+total;
        chart.setAttribute('aria-label',chart.title);
        setProgressText(chart.lastChild,total);
        chart.querySelector('i').replaceChildren(...bins.map(b=>{
          const bar=document.createElement('span');
          bar.style.gridColumn=String(b.minute-start+1);
          bar.title=(b.minute+1)+'분째 · '+b.count+'회';
          bar.style.height=Math.max(20,100*b.count/max)+'%';
          return bar;
        }));
      }
    }else if(chart.dataset.bins){
      delete chart.dataset.bins;
      chart.querySelector('i').replaceChildren();
      setProgressText(chart.lastChild,'');
    }
    const meterLabel=reading.starting?'회차 시작':reading.basis?'시간 기준 추정 진행률':reading.plan?'계획 완료 비율':'AI 작업 진행률';
    if(meter.title!==(reading.basis||''))meter.title=reading.basis||'';
    if(meter.getAttribute('aria-label')!==meterLabel)meter.setAttribute('aria-label',meterLabel);
    if(prior!==(status || 'idle')) host.dataset.status=status || 'idle';
    setProgressText(get('strong'),status==='running' && reading.title || label);
    setProgressText(get('.smart-value'),reading.label);
    elapsed.hidden=!row;
    meter.hidden=!row || !!reading.activity || status==='no-report' || status==='answered' ||
      (number==null && ['continuing','paused','blocked'].includes(status));
    const moved = meter.getAttribute('aria-valuenow') !== (number==null ? null : String(number));
    if (row && before?.requestId === row.requestId && window.hubStyleFx?.enabled()) {
      const changed = prior !== status;
      if (changed || moved) {
        const target = get(changed ? 'strong' : '.smart-value');
        target.getAnimations().find(a => a.id === 'smart-update')?.cancel();
        target.animate([{opacity:.52,translate:'0 2px'}, {opacity:1,translate:'0 0'}],
          {duration:220,easing:'ease-out',id:'smart-update'});
      }
      if (moved && number!=null && !meter.hidden && (status === 'running' || status === 'done'))
        window.hubStyleFx.meter(meter,number);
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
    if (row) {
      const activeGroup=groups.findIndex(group=>group.some(entry=>entry.requestId===row.requestId));
      if (activeGroup>0) groups.unshift(...groups.splice(activeGroup,1));
    }
    // A collapsed Goal with no reports shows only its start and minute count.
    const defer=log.hidden && row?.channel==='goal' && !row.history?.length && !row.previousAttempts?.length;
    currentTimeline=defer?null:timelineFor(groups[0],currentTimeline);
    const latest=currentTimeline?.items[0];
    const message=row?.message;
    const reason=message && latest?.run.request===row.requestId && latest.message===message?latest.reason:'';
    const prefix=reason?reason+' · ':'';
    let noteText=prefix+(progressText(message) || (unknown?'Cursor 응답을 식별할 수 없어 진행률을 확인 중입니다.':status==='running'?'AI가 작업 내용을 확인하고 있습니다.':label));
    const action=progressAction(status,readTerminal());
    const tag=note.firstChild;
    const showTag=!!message && !action && !reading.basis && !reading.activity && status!=='unverified';
    if(tag.hidden===showTag)tag.hidden=!showTag;
    if(showTag)paintProgressTag(tag,progressPhase(message,number));
    else if(tag.dataset.phase){
      delete tag.dataset.phase;
      setProgressText(tag,'');
    }
    const showNote=!!action || status==='unverified' || !!row && (!!message || status==='running');
    if(note.hidden===showNote)note.hidden=!showNote;
    if(['waiting','approval'].includes(status)) {
      if(!review.isConnected) note.lastChild.before(review);
    } else review.remove();
    if(action){
      const question=!review.isConnected ? '' : host.parentElement?.querySelector('[data-prompt-card] .chat-prompt-q')?.textContent?.trim();
      noteText=question || action;
    }
    if(status==='unverified'){
      noteText=({checks:'확인되지 않은 도구 실행이 있습니다. 실행 결과를 확인하세요.',
        reply:'최종 답변을 확인하지 못했습니다. 대화 기록을 확인하세요.'})[row.reason] || '대화와 검증 결과를 확인하세요.';
    }
    tick(noteText);

    const storage=(matchMedia('(max-width:760px)').matches?'ach-mobile-history:':'ach-progress-history:')+data.key;
    if (before?.requestId!==row?.requestId) select.value="";
    if (key!==storage) {
      key=storage;
      select.value="";
      let open=false;
      try { open=localStorage.getItem(key)==='1'; } catch {}
      expand(open);
    } else history();
  }};
};
