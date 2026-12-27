'use strict';

// Project only public status labels. Never include prompts, working directories or session keys.
function currentState(t) {
  if (t.exited !== null || t.status === 'exited' || t.internalSession ||
      t.projectMerge || t.startupHandling || t.startupBlock === 'hooks-running') return;
  if (['not-sent','uncertain'].includes(t.queuedChatState)) return ['wait','전송 확인'];
  if (t.responseKind === 'approval') return ['wait','승인 필요'];
  if (t.responseKind === 'selection') return ['wait','선택 필요'];
  if (t.startupBlock) return ['wait',t.startupBlock === 'login' ? '로그인 필요' : '시작 확인'];
  if (t.needsInput) return ['wait','입력 필요'];
  if (t.stallReason?.label && !['aborted','test_fail'].includes(t.stallReason.code)) return ['wait','상태 확인'];
  if (t.directBusy || t.status === 'busy') return ['busy','진행 중'];
  if (t.unreadDone) return ['reply','새 답변'];
}

function recordWait(row,elapsed) {
  row.minutes=Math.floor(elapsed/60000);
  row.elapsed=elapsed;
}

function collect(snapshot, now, chats) {
  const {terms,attention,activeApiChats} = snapshot;
  if (![terms,attention,activeApiChats].every(Array.isArray)) throw Error('Hub snapshot unavailable');
  const counts = {wait:0, reply:0, review:0, busy:0};
  const items = {wait:[], reply:[], review:[], busy:[]};
  const add = (group, label, t) => {
    counts[group]++;
    const row = {label};
    if (t && /^\d{1,12}$/.test(t.id)) row.term = String(t.id);
    if (group === 'wait' && Number.isSafeInteger(t?.attentionSince) && t.attentionSince > 0 && t.attentionSince <= now)
      recordWait(row,now-t.attentionSince);
    items[group].push(row);
    return row;
  };
  for (const t of terms) {
    const state = currentState(t);
    if (state) add(...state,t);
  }
  const waiting = new Set(activeApiChats.filter(c=>c.internalSession && c.sessionId).map(c=>c.sessionId));
  function addChat(id, kind) {
    if (waiting.has(id)) return;
    waiting.add(id);
    const row=add('wait',kind==='question'?'답변할 질문':'답변 필요');
    // Keep session keys local. One category can use spare slots from the other.
    if (chats && chats[kind].length<8 && typeof id==='string' && /^[\w-][\w.-]{0,199}$/.test(id))
      chats[kind].push({id,row});
  }
  for (const a of attention) {
    if (a.kind === 'structured') {
      addChat(a.id,'question');
    } else add('review',({__proto__:null,projects:'프로젝트 검토',schedules:'예약 확인',recent:'산출물 검증',
      chbook:'공유 이슈','hub-issue':'허브 오류'})[a.kind] || '알림 확인');
  }
  for (const c of activeApiChats) {
    if (c.internalSession || waiting.has(c.sessionId)) continue;
    if (c.status === 'waiting') addChat(c.sessionId,'answer');
    if (c.status === 'working' || c.status === 'stopping') add('busy','진행 중');
  }
  return {at:now,counts,items};
}

// Studio reads ccd stdout through an 8192-byte pipe. Keep the usual shape
// when it fits. Extra rows travel as (minutes, count, over) triples.
function fitBrief(data) {
  const fits=()=>Buffer.byteLength(JSON.stringify(data))+2<=8192;
  const pack=bins=>bins.flatMap(b=>[b.minutes,b.count,b.over]);
  const rows=Object.entries(data.waitBuckets);
  for (const [key,bins] of rows) {
    if (bins.length>64) (data.waitTriples??={})[key]=pack(bins.splice(64));
  }
  if (fits()) return data;
  const packed=data.waitTriples??={};
  for (const [key,bins] of rows) packed[key]=pack(bins).concat(packed[key]||[]);
  delete data.waitBuckets;
  if (fits()) return data;
  // Keep the largest common prefix that fits. Clients require at least
  // 64 minute buckets per reason when shorter waits have been omitted.
  const full=Object.entries(packed);
  function trim(cap) {
    for (const [key,values] of full) packed[key]=values.slice(0,cap*3);
  }
  let low=63,high=Math.max(...full.map(([,values])=>values.length/3));
  while (high-low>1) {
    const middle=Math.floor((low+high)/2);
    trim(middle);
    if (fits()) low=middle;
    else high=middle;
  }
  if (low<64) delete data.waitTriples;
  else trim(low);
  return data;
}

function summarize({at,counts,items},days) {
  items.wait.sort((a,b)=>(b.minutes??-1)-(a.minutes??-1));
  const fields={'승인 필요':'approval','선택 필요':'selection','로그인 필요':'login','입력 필요':'input',
    '답변 필요':'answer','답변할 질문':'question','전송 확인':'delivery','시작 확인':'startup','상태 확인':'status'};
  const reasons=Object.fromEntries(Object.values(fields).map(field=>[field+'Count',0]));
  const waitTimes={},waitBuckets={},waitDisabled={},times={all:[]};
  for (const row of items.wait) {
    const {label,minutes,elapsed}=row;
    delete row.elapsed;
    if (!Object.hasOwn(fields,label)) continue;
    const field=fields[label];
    reasons[field+'Count']++;
    if (row.disabled) {
      waitDisabled[field]=(waitDisabled[field]||0)+1;
      delete row.disabled;
    }
    if (minutes===undefined) continue;
    times.all.push(elapsed);
    (times[field]??=[]).push(elapsed);
    const time=waitTimes[field]??={known:0,longest:0};
    time.known++;
    time.longest=Math.max(time.longest,minutes);
    // Sorted public minute counts. Distinguish exactly N minutes from more than N.
    const bins=waitBuckets[field]??=[];
    if (bins.at(-1)?.minutes!==minutes) {
      if (bins.length>=512) continue;
      bins.push({minutes,count:0,over:0});
    }
    const bin=bins.at(-1);
    bin.count++;
    if (elapsed%60000) bin.over++;
  }
  for (const list of Object.values(items)) list.splice(4);
  const data=fitBrief({version:1,at,counts,items,...reasons,waitTimes,waitBuckets,waitDisabled,...(days&&{days})});
  // Optional whole seconds. Never displace a minute bucket or send per-job timestamps.
  if (times.all.length) {
    const stats={};
    for (const [key,values] of Object.entries(times)) {
      values.sort((a,b)=>a-b);
      const n=values.length,mid=Math.floor(n/2);
      stats[key]={known:n,shortest:Math.floor(values[0]/1000),longest:Math.floor(values[n-1]/1000),
        median:Math.floor((values[mid]+values[n-1-mid])/2000),
        mean:Math.floor(values.reduce((a,b)=>a+b,0)/n/1000)};
    }
    const fits=()=>Buffer.byteLength(JSON.stringify({...data,waitStats:stats}))+2<=8192;
    if (fits()) data.waitStats=stats;
    else {
      // Retain the previous three aggregates when seconds for the maximum don't fit.
      for (const entry of Object.values(stats)) delete entry.longest;
      if (fits()) data.waitStats=stats;
    }
  }
  return data;
}

module.exports = function hudBrief(snapshot, now = Date.now()) {
  return summarize(collect(snapshot,now));
};

async function waitTime(api,at,{id,row}) {
  const p=await api('/api/chat-progress?sessionId='+encodeURIComponent(id));
  if (p?.available!==true || p.key!==id) return;
  if (p.enabled===false) row.disabled=true;
  if (p.enabled!==true ||
      typeof p.currentId!=='string' || !p.currentId || !Array.isArray(p.recent)) return;
  const matches=p.recent.filter(r=>r?.requestId===p.currentId);
  if (matches.length!==1) return;
  const [r]=matches;
  if (r.channel!=='structured' || r.endedAt!=null ||
      r.status!=='waiting' && !(row.label==='답변 필요' && r.status==='approval')) return;
  const {startedAt,waitingSince}=r;
  if (Number.isSafeInteger(startedAt) && startedAt>0 && Number.isSafeInteger(waitingSince) &&
      startedAt<=waitingSince && waitingSince<=at) recordWait(row,at-waitingSince);
}

// Eight optional reads at most, four in flight per group. A slow or failed
// first pass must not add another network timeout to the brief.
async function readWaits(api,at,{question,answer}) {
  const first=[...question.slice(0,4),...answer.slice(0,4)];
  const results=await Promise.allSettled(first.map(c=>waitTime(api,at,c)));
  const elapsed=Date.now()-at;
  if (first.length===8 || elapsed<0 || elapsed>150 || results.some(r=>r.status==='rejected')) return;
  const extra=[...question.slice(4),...answer.slice(4)].slice(0,8-first.length);
  await Promise.allSettled(extra.map(c=>waitTime(api,at,c)));
}

// Allow for CLI startup and relay delivery inside the phone's eight-second limit.
module.exports.readLocal = get => {
  const deadline=performance.now()+6400, retried=new Set();
  const send=async (path,limit)=>{
    const remaining=Math.floor(deadline-performance.now());
    if(remaining<=0)throw Error('HUD deadline');
    const signal=AbortSignal.timeout(Math.min(limit,remaining));
    const data=await get(path,signal);
    signal.throwIfAborted();
    return data;
  };
  return module.exports.read(async (path,onRetry)=>{
    const primary=path==='/api/overview'||path==='/api/work-summary';
    try {
      return await send(path,primary?3600:1800);
    } catch(error) {
      const transient=[502,503,504].includes(error?.status)||error?.name==='TimeoutError'||
        ['ECONNRESET','EPIPE','UND_ERR_SOCKET','ECONNREFUSED'].includes(error?.cause?.code);
      if(!primary||!transient||retried.has(path)||deadline-performance.now()<400)throw error;
      retried.add(path);
      await new Promise(resolve=>setTimeout(resolve,100));
      onRetry?.();
      return send(path,1200);
    }
  });
};

module.exports.read=async api=>{
  const readDays=require('./hud-days').start(api);
  const chats={question:[],answer:[]};
  let overview,work;
  try {
    overview=await api('/api/overview');
    work=collect(overview,Date.now(),chats);
  } catch (error) {
    const days=await readDays();
    if(!days)throw error;
    // Empty objects keep the relay envelope without suggesting zero live jobs.
    return {version:1,at:Date.now(),liveUnavailable:true,counts:{},items:{},days};
  }
  const reads=readWaits(api,work.at,chats);
  const progress=work.items.busy.slice(0,4).filter(r=>r.term).map(async r=>{
    const term=overview.terms.find(t=>String(t.id)===r.term);
    const start=Number.isSafeInteger(term?.startedAt)&&term.startedAt>0?'&startedAt='+term.startedAt:'';
    const p=await api('/api/chat-progress?termId='+r.term+start).catch(()=>null);
    if(p?.enabled!==true||p.available===false||term?.sessionId&&term.sessionId!==p.key||
       typeof p.currentId!=='string'||!p.currentId||!Array.isArray(p.recent))return;
    const matches=p.recent.filter(x=>x?.requestId===p.currentId);
    if(matches.length!==1)return;
    const [v]=matches;
    if(v.status!=='running'||v.endedAt!=null||!Number.isInteger(v.percent)||v.percent<0||v.percent>=100||
       !Number.isSafeInteger(v.startedAt)||v.startedAt<=0||v.startedAt>work.at)return;
    r.percent=v.percent;
    r.startedAt=v.startedAt;
  });
  await Promise.all([reads,...progress]);
  return summarize(work,await readDays());
};
