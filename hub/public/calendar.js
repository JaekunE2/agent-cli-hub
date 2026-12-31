// Calendar view: month grid + agenda over todo.md deadlines (tasks · milestones), the hub's own
// events and the connected Google / Teams calendars. Data: /api/calendar.
'use strict';
const CAL = { month: null, day: null, data: null };
const CAL_KIND = {
  task: { cls: 'ck-task', label: '할 일' }, milestone: { cls: 'ck-ms', label: '마일스톤' },
  event: { cls: 'ck-ev', label: '일정' }, gcal: { cls: 'ck-g', label: '구글' }, mscal: { cls: 'ck-ms365', label: 'Teams' },
};
// Korean national public holidays from the official almanacs and later government notices.
// https://astro.kasi.re.kr/kor/life/post/almanac
// https://www.law.go.kr/lsInfoP.do?lsId=014112
const CAL_KR_FIXED = {
  '01-01': '신정', '03-01': '삼일절', '05-05': '어린이날', '06-06': '현충일',
  '08-15': '광복절', '10-03': '개천절', '10-09': '한글날', '12-25': '성탄절',
};
const CAL_KR_HOLIDAYS = {
  2025: {
    '01-27': '임시공휴일', '01-28': '설날 연휴', '01-29': '설날', '01-30': '설날 연휴',
    '03-03': '대체공휴일', '05-05': '어린이날 · 부처님 오신 날', '05-06': '대체공휴일',
    '06-03': '대통령선거일', '10-05': '추석 연휴', '10-06': '추석', '10-07': '추석 연휴', '10-08': '대체공휴일',
  },
  2026: {
    '02-16': '설날 연휴', '02-17': '설날', '02-18': '설날 연휴', '03-02': '대체공휴일',
    '05-01': '노동절', '05-24': '부처님 오신 날', '05-25': '대체공휴일', '06-03': '전국동시지방선거',
    '07-17': '제헌절', '08-17': '대체공휴일', '09-24': '추석 연휴', '09-25': '추석',
    '09-26': '추석 연휴', '10-05': '대체공휴일',
  },
  2027: {
    '02-06': '설날 연휴', '02-07': '설날', '02-08': '설날 연휴', '02-09': '대체공휴일',
    '05-01': '노동절', '05-03': '대체공휴일', '05-13': '부처님 오신 날',
    '07-17': '제헌절', '07-19': '대체공휴일', '08-16': '대체공휴일',
    '09-14': '추석 연휴', '09-15': '추석', '09-16': '추석 연휴',
    '10-04': '대체공휴일', '10-11': '대체공휴일', '12-27': '대체공휴일',
  },
};
function calHolidayName(date) {
  const year = CAL_KR_HOLIDAYS[date.slice(0, 4)], monthDay = date.slice(5);
  return year ? year[monthDay] || CAL_KR_FIXED[monthDay] || '' : '';
}
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const todayStr = () => ymd(new Date());
const calDayLabel = (s,withYear=false) => { const d = new Date(s + 'T00:00:00'); return d.toLocaleDateString((document.documentElement.lang === 'en' ? 'en-US' : 'ko-KR'), { ...(withYear && {year:'numeric'}), month: 'long', day: 'numeric', weekday: 'short' }); };
const dDay = (s) => { const n = Math.round((new Date(s + 'T00:00:00') - new Date(todayStr() + 'T00:00:00')) / 864e5); return n === 0 ? 'D-day' : n > 0 ? `D-${n}` : `D+${-n}`; };

async function loadCalendar() {
  const request = CAL.read = Symbol();
  try {
    const next = await api('/api/calendar', {requireOk:true});
    if (!Array.isArray(next?.items)) throw Error('일정 응답이 올바르지 않습니다.');
    if (request === CAL.read) CAL.data = next;
  } catch (e) {
    if (request === CAL.read) CAL.data = { items:[], google:{}, ...CAL.data, loadFailed:true, error:e.message };
  }
  queueHubPaint();
  return CAL.data;
}

function viewCalendar() {
  const gen = viewGen;
  if (!CAL.month) { const d = new Date(); CAL.month = new Date(d.getFullYear(), d.getMonth(), 1); }
  if (CAL.data) paintCalendar();
  else $('#view').innerHTML = '<div class="empty" style="padding:20px">불러오는 중…</div>';
  $('#view').onclick = async e => {
    const retry = e.target.closest('[data-cal-retry]');
    if (!retry) return calClick(e);
    retry.disabled = true;
    await loadCalendar();
    if (gen === viewGen) paintCalendar();
  };
  const refresh=async()=>{
    if (gen!==viewGen || document.hidden || CAL.syncing) return;
    await loadCalendar();
    if (gen!==viewGen) return;
    paintCalendar();
    const ms=CAL.data?.ms;
    if(ms?.connected && !CAL.data.loadFailed && !CAL.data.readOnly &&
        Date.now()-(Date.parse(ms.lastSync)||0)>300000 && Date.now()-(CAL.lastMsAttempt||0)>60000){
      CAL.lastMsAttempt=Date.now();
      await calSyncAll('ms',true);
    }
  };
  CAL.stopWatch?.();
  const timer=setInterval(()=>gen!==viewGen?stop():refresh(),60000);
  const stop=()=>{clearInterval(timer);window.removeEventListener('focus',refresh);};
  CAL.stopWatch=stop;
  window.addEventListener('focus',refresh);
  void refresh();
}

function calShift(ds,n) {
  const date = new Date(ds+'T12:00:00');
  date.setDate(date.getDate()+n);
  return ymd(date);
}
function calContains(it,ds) {
  return it.date<=ds && ds<=(it.endDate || it.date);
}

// Clip each all-day ribbon to the current week and reserve its lane in all seven cells.
function calBands(dates,items) {
  const spans=items.filter(it=>it.endDate>it.date).sort((a,b)=>a.date.localeCompare(b.date));
  const rows=[];
  let html='';
  for (let i=0;i<dates.length;i+=7) {
    const week=dates.slice(i,i+7), ends=[];
    for (const it of spans) {
      const from=week.findIndex(ds=>calContains(it,ds));
      if (from<0) continue;
      const to=week.findLastIndex(ds=>calContains(it,ds));
      let lane=ends.findIndex(last=>last<from);
      if (lane<0) lane=ends.length;
      ends[lane]=to;
      html+=`<button class="cw-band ${esc(CAL_KIND[it.kind].cls)}" data-cit="${esc(it.id)}" style="grid-row:${2+i/7};grid-column:${from+1}/${to+2};--lane:${lane}" title="${esc(it.title)}">${esc(it.title)}</button>`;
    }
    rows.push(ends.length);
  }
  return {html,rows};
}

const calMinutes = hm => {
  const [h,m]=String(hm).split(':').map(Number);
  return h*60+m;
};
const calClock = n => String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');

function calBlocks(items) {
  const blocks=items.filter(it=>it.time).map(it=>{
    const start=calMinutes(it.time), finish=calMinutes(it.end);
    const end=finish>start ? finish : Math.min(1440,start+60);
    return {it,start,end,bottom:Math.max(start+25,end)};
  }).filter(b=>b.start>=0 && b.start<1440).sort((a,b)=>a.start-b.start || b.end-a.end);
  let group, ends, limit=0;
  for (const block of blocks) {
    if (block.start>=limit) { group={count:0}; ends=[]; }
    let lane=ends.findIndex(end=>end<=block.start);
    if (lane<0) lane=ends.length;
    ends[lane]=block.bottom;
    limit=Math.max(limit,block.bottom);
    group.count=ends.length;
    Object.assign(block,{lane,group});
  }
  return blocks.map(({it,start,end,lane,group})=>{
    const name=it.time+(it.end?'–'+it.end:'')+' '+it.title;
    const width=100/group.count;
    return `<button class="cw-block ${esc(CAL_KIND[it.kind].cls)}" data-cit="${esc(it.id)}" data-overlap-count="${group.count}" draggable="${it.kind==='event'}"
      style="top:${start}px;height:${end-start}px;left:${width*lane}%;width:calc(${width}% - 2px);--lane:${lane};--lanes:${group.count}" title="${esc(name)}" aria-label="${esc(name)}">${esc(it.title)}<small>${esc(it.time)}</small></button>`;
  }).join('');
}

function calWeek(days,byDate,selected,today) {
  const labels=['월','화','수','목','금','토','일'];
  const hours=Array.from({length:24},(_,i)=>`<span>${calClock(i*60)}</span>`).join('');
  const cols=days.map(ds=>byDate.get(ds)||[]);
  return `<div class="cw-scroll" tabindex="0" role="region" aria-label="주간 시간표">
    <div class="cw-grid">
      <div class="cw-head"><span>종일</span>${days.map((ds,i)=>`<div>
        <button data-jump="${ds}" class="${ds===today?'today':''}" aria-pressed="${ds===selected}">${labels[i]} ${Number(ds.slice(-2))}</button>
        ${cols[i].filter(it=>!it.time).map(it=>`<button class="cw-all ${esc(CAL_KIND[it.kind].cls)}" data-cit="${esc(it.id)}" title="${esc(it.title)}">${esc(it.title)}</button>`).join('')}
      </div>`).join('')}</div>
      <div class="cw-hours">${hours}</div>${days.map((ds,i)=>`<div data-slot="${ds}" class="${ds===selected?'picked':''}">${calBlocks(cols[i])}</div>`).join('')}
      ${days.includes(today)?'<div class="cw-now" aria-hidden="true"></div>':''}
    </div></div>
    <div class="cw-help">빈칸을 눌러 일정 추가 · 내 일정을 끌어 15분 단위로 이동 후 저장</div>`;
}

let calNowTimer;
function calBindWeek(previous) {
  clearTimeout(calNowTimer);
  const pane=$('.cw-scroll');
  if (!pane) return;
  const line=$('.cw-now',pane);
  const now=new Date();
  const offset=now.getHours()*60+now.getMinutes();
  const focus=$('[data-slot].picked',pane);
  pane.scrollTop=previous?.scrollTop ?? Math.max(0,(line?offset:540)-170);
  pane.scrollLeft=previous?.scrollLeft ?? Math.max(0,(focus?.offsetLeft || 0)-pane.clientWidth/2);
  function tick() {
    if (!pane.isConnected) return;
    const d=new Date();
    if (ymd(d)!==ymd(now)) return paintCalendar();
    if (line) {
      line.style.top=(d.getHours()*60+d.getMinutes())+'px';
      line.dataset.time=calClock(d.getHours()*60+d.getMinutes());
    }
    calNowTimer=setTimeout(tick,60000-d.getSeconds()*1000);
  }
  tick();
  const minute=(e,slot,delta=0)=>Math.round((e.clientY-slot.getBoundingClientRect().top-delta)/15)*15;
  pane.onclick=e=>{
    if (!e.target.matches('[data-slot]')) return;
    const start=Math.min(1425,Math.max(0,minute(e,e.target)));
    calEventDialog({date:e.target.dataset.slot,time:calClock(start),end:start<1380?calClock(start+60):null});
  };
  let moving,grab;
  const preview=document.createElement('span');
  preview.className='cw-preview';
  pane.ondragstart=e=>{
    const btn=e.target.closest('.cw-block[draggable=true]');
    if (!btn) return;
    moving=window.__calItems.find(it=>it.kind==='event' && it.id===btn.dataset.cit);
    if (!moving) return;
    grab=e.clientY-btn.getBoundingClientRect().top;
    e.dataTransfer.effectAllowed='move';
    e.dataTransfer.setData('text/plain',moving.id);
  };
  pane.ondragend=()=>{ moving=null; preview.remove(); };
  pane.ondragover=pane.ondrop=e=>{
    const slot=e.target.closest('[data-slot]');
    if (!slot || !moving) return;
    e.preventDefault();
    const duration=moving.end?calMinutes(moving.end)-calMinutes(moving.time):0;
    const start=Math.max(0,Math.min(Math.floor((1439-duration)/15)*15,minute(e,slot,grab)));
    const time=calClock(start), end=duration?calClock(start+duration):null;
    if (e.type==='drop') {
      const event={...moving,date:slot.dataset.slot,time,end};
      pane.ondragend();
      calEventDialog(event);
    } else {
      preview.textContent=time;
      preview.style.top=start+'px';
      slot.append(preview);
    }
  };
}

function calConnection(data) {
  if (CAL.syncing) return '<div class="hub-stale" role="status">외부 캘린더 동기화 중…</div>';
  if (data.loadFailed) return '<div class="hub-stale" role="status">일정을 불러오지 못했습니다. <button type="button" class="btn-sm" data-cal-retry>다시 불러오기</button></div>';
  const g=data.google, ms=data.ms;
  const auth=isGoogleTokenError(g);
  const failed=[g?.connected && g.error && 'Google',ms?.connected && ms.error && 'Teams'].filter(Boolean);
  if (!auth && !failed.length) return '';
  const label=auth?'Google 캘린더 재인증 필요':failed.join(' · ')+' 동기화 실패';
  const action=auth ? g.configured?'reauth':'integrations' : failed.length>1?'syncall':failed[0]==='Google'?'gsync':'mssync';
  return `<div class="hub-stale cal-warning" role="status"><span>${label}</span>
    <button type="button" class="btn-sm" data-cal="${action}">${auth?(g.configured?'다시 인증':'연동 관리'):'다시 시도'}</button></div>`;
}

function paintCalendar(notice='') {
  if (state.sel.kind !== 'calendar') return;
  const previous = $('.cal-shell')?.dataset;
  const oldPane = $('.cw-scroll');
  const prevWeek = oldPane && {scrollTop:oldPane.scrollTop, scrollLeft:oldPane.scrollLeft};
  const top = $('.cal-shell .sys-body')?.scrollTop || 0;
  const target = document.activeElement?.dataset.cal;
  const d = CAL.data || { items: [] }, g = d.google || {}, ms = d.ms || {};
  const previousAgenda = $('.cal-upcoming');
  const m = CAL.month, y = m.getFullYear(), mo = m.getMonth();
  const googleOk = g.connected && !g.error && !isGoogleTokenError(g);
  const teamsOk = ms.connected && !ms.error;
  const connN = Number(!!teamsOk) + Number(!!googleOk);
  const ico = window.UI_ICO || window.ICO || {};
  const en = document.documentElement.lang === 'en';
  const monthText = en
    ? new Date(y, mo).toLocaleString('en-US', { month: 'short', year: 'numeric' })
    : `${y}년 ${mo + 1}월`;
  setBar('');
  const calMoreTitle = connN ? `외부 캘린더 동기화 및 연동 (${connN}개 연결됨)` : '외부 캘린더 동기화 및 연동';
  const t = todayStr();
  const selected = CAL.day || t;
  const weekly = CAL.mode === 'week';
  const monday = calShift(selected, -((new Date(selected+'T12:00:00').getDay()+6)%7));
  const days = Array.from({length:7}, (_,i)=>calShift(monday,i));
  const period = weekly ? days[0].slice(5).replace('-','.')+' – '+days[6].slice(5).replace('-','.') : monthText;
  const unit = weekly ? '주' : '달';
  const calActs = `
    <div class="btn-grp" role="group" aria-label="${unit} 이동">
      <button data-cal="prev" aria-label="${'이전'} ${unit}" title="${'이전'} ${unit}">${ico.chevLeft || '‹'}</button>
      <b class="cal-month">${esc(period)}</b>
      <button data-cal="next" aria-label="${'다음'} ${unit}" title="${'다음'} ${unit}">${ico.chevRight || '›'}</button>
    </div>
    <button class="ghost btn-sm" data-cal="today" aria-disabled="${t===selected}" title="${t===selected?'오늘을 보고 있습니다':'오늘로 이동'}">오늘</button>
    <button class="btn-sm" data-cal="addtask" aria-label="할 일 추가" title="todo.md에 마감 있는 할 일 추가">${ico.plus || ''} 할 일</button>
    <button class="primary btn-sm" data-cal="addev" aria-label="일정 추가">${ico.plus || ''} 일정</button>
`;
  const selectedHoliday = calHolidayName(selected);
  const upcomingOpen = previousAgenda?.dataset.day === selected ? previousAgenda.open : null;
  const items = d.items || [], byDate = new Map();
  const overN = items.filter((x) => x.kind === 'task' && !x.done && x.date < t).length;
  const sysTop = `<div class="sys-top cal-top">
    <div class="tablist" role="tablist" data-keyboard-tabs aria-label="일정 메뉴">
      <button type="button" role="tab" class="on" aria-selected="true">${ico.calendar || ''} <span>캘린더</span>${overN ? ` <span class="badge lim" style="margin-left:3px">${overN}</span>` : ''}</button>
      <button type="button" role="tab" data-cal="schedules" aria-selected="false">${ico.clock || ''} <span>스케줄</span></button>
    </div>
    <button class="ghost btn-sm" data-cal="more" aria-label="캘린더 연동 메뉴" aria-haspopup="menu" aria-expanded="false" title="${esc(calMoreTitle)}">${ico.refresh || ''} 연동</button>
    <div class="sys-acts">${calActs}</div>
  </div>`;

  const first = new Date(y, mo, 1), start = new Date(first);
  start.setDate(1 - ((first.getDay() + 6) % 7));
  const dates = Array.from({length:42},(_,i)=>calShift(ymd(start),i));
  for (const it of items) {
    const span = it.endDate > it.date ? dates.filter(ds=>calContains(it,ds)) : [it.date];
    for (const ds of span) {
      if (!byDate.has(ds)) byDate.set(ds, []);
      byDate.get(ds).push(it);
    }
  }
  const selectedItems = byDate.get(selected) || [];
  for (const s of d.sources || []) if (!CAL_KIND[s.id]) CAL_KIND[s.id] = { cls: s.cls || 'ck-g', label: s.label || s.id };
  const order = new Proxy({ event: 0, mscal: 1, gcal: 1, task: 2, milestone: 3 }, { get: (o, k) => (k in o ? o[k] : 1) });
  for (const list of byDate.values()) list.sort((a, b) => (order[a.kind] - order[b.kind]) || String(a.time || '').localeCompare(String(b.time || '')) || a.title.localeCompare(b.title));
  window.__calItems = items;
  const chip = (it) => `<span aria-hidden="true" class="cal-mark cchip ${esc(CAL_KIND[it.kind].cls)}"></span><button type="button" class="cchip ${esc(CAL_KIND[it.kind].cls)}${it.kind === 'task' && it.done ? ' done' : ''}" data-cit="${esc(it.id)}" title="${esc(it.title)}">${it.time ? `<b>${esc(it.time)}</b> ` : ''}${it.kind === 'task' ? (it.done ? '☑ ' : '☐ ') : it.kind === 'milestone' ? '◆ ' : ''}${esc(it.title)}</button>`;

  // month grid (Mon-first), 6 weeks
  const bands = calBands(dates, items);
  let mini = '';
  let cells = '';
  for (let i = 0; i < 42; i++) {
    const day = new Date(start); day.setDate(start.getDate() + i);
    const ds = ymd(day), all = byDate.get(ds) || [];
    const list = all.filter(it=>!(it.endDate > it.date));
    mini += `<button data-jump="${ds}" aria-label="${esc(calDayLabel(ds))}" aria-pressed="${ds===selected}" class="${day.getMonth()!==mo?'out':''} ${ds===t?'today':''} ${all.length?'marked':''}">${day.getDate()}</button>`;
    const holiday = calHolidayName(ds);
    const weekend = day.getDay() === 6 ? ' cal-sat' : day.getDay() === 0 ? ' cal-sun' : '';
    const more = list.length > 2 ? `<button type="button" class="cmore" data-cday="${ds}" data-count="${all.length}" aria-label="${esc(calDayLabel(ds))} · 일정 ${all.length}건 모두 보기">+${list.length - 2}</button>` : '';
    cells += `<div class="cday${day.getMonth() !== mo ? ' out' : ''}${ds === t ? ' today' : ''}${ds === selected ? ' selected' : ''}${weekend}${holiday ? ' cal-holiday' : ''}" data-cday="${ds}"${bands.rows[Math.floor(i/7)]?' data-bands':''} style="grid-area:${2+Math.floor(i/7)}/${1+i%7};--bands:${bands.rows[Math.floor(i/7)]}">
      <div class="cal-date"><button type="button" class="cnum" data-cal-day="${ds}" aria-label="${day.getDate()} · ${esc(holiday ? `${calDayLabel(ds)} · ${holiday}` : calDayLabel(ds))} · ${all.length}" aria-pressed="${ds === selected}">${day.getDate()}</button>${holiday ? `<span class="cal-holiday-name" title="${esc(holiday)}">${esc(holiday)}</span>` : ''}<span class="cw-dots" aria-hidden="true">${list.slice(0,3).map(it=>`<i class="cdot ${esc(CAL_KIND[it.kind].cls)}"></i>`).join('')}</span></div>${list.slice(0, 2).map(chip).join('')}${more}</div>`;
  }
  const head = ['월', '화', '수', '목', '금', '토', '일'].map((x, i) => `<div class="chead${i === 5 ? ' cal-sat' : i === 6 ? ' cal-sun' : ''}">${x}</div>`).join('');

  // agenda: today, overdue tasks, next 14 days
  const open = items.filter((x) => !(x.kind === 'task' && x.done));
  const over = items.filter((x) => x.kind === 'task' && !x.done && x.date < t).sort((a, b) => a.date.localeCompare(b.date));
  const soon = open.filter((x) => x.date >= t && x.date <= ymd(new Date(Date.now() + 14 * 864e5))).sort((a, b) => a.date.localeCompare(b.date) || String(a.time || '').localeCompare(String(b.time || '')));
  const row = (it, showSource = false, due = '') => `<button type="button" class="crow" data-cit="${esc(it.id)}"><span class="cdot ${CAL_KIND[it.kind].cls}" aria-hidden="true"></span><span class="ct">${calEntryWhen(it)}${esc(it.title)}${showSource ? ` <span class="badge">${esc(CAL_KIND[it.kind].label)}</span>` : ''}${it.who ? ` <span class="empty">@${esc(it.who)}</span>` : ''}${due ? ` <span class="muted">${esc(due)}</span>` : ''}</span></button>`;
  const groups = [];
  for (const it of soon) { if (!groups.length || groups[groups.length - 1][0] !== it.date) groups.push([it.date, []]); groups[groups.length - 1][1].push(it); }
  const overBlock = over.length ? `<details class="cag warn"><summary>지난 마감 · 미완료 ${over.length}</summary>${over.map(it => row(it, false, calDayLabel(it.date) + ' · ' + dDay(it.date))).join('')}</details>` : '';
  const agenda = `${groups.map(([ds, xs]) => `<div class="cag"><b>${ds === t ? '오늘 · ' : ''}${esc(calDayLabel(ds))} <span class="empty">${dDay(ds)}</span></b>${xs.map((it) => row(it)).join('')}</div>`).join('') || '<div class="empty">앞으로 2주 동안 일정이 없습니다</div>'}`;

  const gNote = googleOk ? `구글: ${esc(g.account || '연결됨')}` : '';
  const msNote = teamsOk ? `Teams: ${esc(ms.label || '연결됨')} (${ms.count || 0}건)` : '';
  const srcNotes = (d.sources || []).map((s) => `${esc(s.label || s.id)}: ${s.count || 0}건${s.error ? ` · <span style="color:var(--danger)">${esc(s.error)}</span>` : ''}`);
  const modes = [['month',en?'Month':'월'],['week','주'],['list','목록']];
  const monthStart=ymd(first), monthEnd=ymd(new Date(y,mo+1,0));
  const visible=items.filter(it=>it.date<=(weekly?days[6]:monthEnd) && (it.endDate||it.date)>=(weekly?days[0]:monthStart));
  const countLabel = en ? visible.length+(visible.length===1?' item':' items') : `${weekly?'주간':'월간'} 일정 · ${visible.length}건`;
  const toolbar = `<div class="cw-bar"><b>${countLabel}</b><div class="btn-grp" role="group" aria-label="캘린더 보기">${modes.map(([id,label])=>`<button data-cal="${id}" aria-pressed="${(CAL.mode||'month')===id}">${label}</button>`).join('')}</div></div>`;
  const main = weekly ? calWeek(days,byDate,selected,t) : CAL.mode==='list'
    ? dates.filter(ds=>ds>=monthStart && ds<=monthEnd && byDate.has(ds)).map(ds=>{
      const events=byDate.get(ds).filter(it=>it.date===ds || ds===monthStart);
      return !events.length ? '' :
      `<section class="cag cw-list"><button data-jump="${ds}" aria-pressed="${ds===selected}">${esc(calDayLabel(ds))}</button>${events.map(it=>row(it,true)).join('')}</section>`;
    }).join('') || '<div class="empty">이 달에 등록된 일정이 없습니다.</div>'
    : `<div class="cgrid">${head}${cells}${bands.html}</div>`;
  const extSummary = [...srcNotes, msNote, gNote, d.todoError ? `<span style="color:var(--danger)">${esc(d.todoError)}</span>` : ''].filter(Boolean).join(' · ');
  $('#view').innerHTML = `<div class="sys-shell cal-shell"><h1 class="sr-only">캘린더</h1>${sysTop}<div class="sys-body"><div class="calwrap"><div class="calmain"><div data-cal-connection>${calConnection(d)}</div>${toolbar}${main}
      <div class="empty" style="padding:6px 2px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px">
        <span class="ck-legend"><span class="cdot ck-ev"></span>일정 <span class="cdot ck-task"></span>할 일 <span class="cdot ck-ms"></span>마일스톤 <span class="cdot ck-ms365"></span>Teams <span class="cdot ck-g"></span>구글</span>
        <span>${extSummary}</span>
      </div></div>
    <div class="calside"><div class="cag cw-mini"><b>${esc(monthText)}</b><div>${head}${mini}</div></div><section class="cag cal-selected" aria-live="polite"><h2>${esc(calDayLabel(selected,true))} · ${selectedItems.length}</h2>${notice && typeof notice==='string' ? `<span class="badge" role="status">${esc(notice)}</span>` : ''}${selectedHoliday ? `<div class="cal-holiday cal-holiday-name">${esc(selectedHoliday)}</div>` : ''}${selectedItems.map((it) => row(it, true)).join('') || '<div class="row cal-first"><button type="button" data-cal="addev">일정 추가</button><button type="button" data-cal="addtask">할 일 추가</button></div>'}</section>
      ${overBlock}${!groups.length ? agenda : `<details class="cal-upcoming" data-day="${esc(selected)}"${(upcomingOpen ?? !selectedItems.length) ? ' open' : ''}><summary>다가오는 일정</summary>${agenda}</details>`}</div></div></div></div>`;
  calBindWeek(prevWeek);
  $('.cal-shell .sys-body').scrollTop = top;
  const shell = $('.cal-shell');
  shell.dataset.day = selected;
  shell.onkeydown = e => {
    const ds = e.target.dataset.calDay;
    if (!ds || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    const n = {ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[e.key];
    if (!Number.isInteger(n)) return;
    e.preventDefault();
    e.stopPropagation();
    calSelectDay(calShift(ds,n))?.scrollIntoView({block:'nearest'});
  };
  shell.dataset.mode = CAL.mode || 'month';
  if (previous?.day && (previous.day !== selected || previous.mode !== shell.dataset.mode)) {
    const direction = previous.day === selected ? 0 : previous.day < selected ? 1 : -1;
    if (direction) shell.dataset.turn = direction > 0 ? 'next' : 'prev';
    const period = previous.day.slice(0,7) !== selected.slice(0,7);
    if (period || weekly || previous.mode !== shell.dataset.mode)
      window.hubStyleFx?.reveal?.(shell,'.cgrid,.cw-scroll,.cw-list',direction);
    window.hubStyleFx?.reveal?.($('.cal-selected',shell), ':scope > *',direction);
  }
  if (target) $(`[data-cal="${target}"]`)?.focus({preventScroll:true});
}

const isGoogleTokenError = (r) => r?.needsReauth ?? /invalid_grant|expired or revoked/i.test(String(r?.error || ''));
async function startGoogleCalendarAuth() {
  if (CAL.authorizing) return false;
  CAL.authorizing=true;
  const gen=viewGen;
  const r = await api('/api/calendar/google/auth').catch((er) => ({ error: er.message })).finally(()=>{CAL.authorizing=false;});
  if (gen!==viewGen || state.sel.kind!=='calendar') return false;
  if (r.error) { toast(r.error, 8000, 'danger'); return false; }
  if (!/^https:\/\/accounts\.google\.com\//.test(r.url)) {
    toast('Google 로그인 주소를 확인할 수 없습니다.',6000,'danger');
    return false;
  }
  const open=()=>window.openExternalUrl(r.url,{privateLink:true}).catch(()=>false);
  const opened=await open();
  if (!opened) {
    const d=openDrawer({
      title: 'Google 캘린더 인증',
      width: 440,
      bodyHTML: `<div class="empty" style="padding:0;line-height:1.5">브라우저 팝업이 차단되어 자동으로 열지 못했습니다. 아래 버튼을 눌러 구글 인증을 진행하세요.</div>
        <div class="row" style="margin-top:10px;gap:8px"><button type="button" class="primary" data-open-google>구글 인증 페이지 열기</button></div>`,
    });
    const retry=$('[data-open-google]',d);
    retry.onclick=async()=>{
      retry.disabled=true;
      if (await open()) { CAL.awaitingGoogle=true; d.close(); }
      else { retry.disabled=false; toast('브라우저에서 팝업을 허용한 뒤 다시 시도하세요.'); }
    };
    return false;
  }
  CAL.awaitingGoogle=true;
  return true;
}

async function calAuthReturn() {
  if (!CAL.awaitingGoogle || document.hidden) return;
  CAL.awaitingGoogle=false;
  if (state.sel.kind!=='calendar') return;
  const gen=viewGen;
  await loadCalendar();
  if (gen===viewGen) paintCalendar();
}
window.addEventListener('focus',calAuthReturn);
document.addEventListener('visibilitychange',calAuthReturn);

async function calSyncAll(only,silent=false) {
  if (CAL.syncing) return;
  const providers=['ms','google'].filter(id=>(!only || only===id) && CAL.data?.[id]?.connected);
  if (!providers.length) return toast('연결된 캘린더 없음');
  CAL.syncing=true;
  const restoreFocus=document.activeElement?.closest('[data-cal-connection]');
  const notice=$('[data-cal-connection]');
  if (notice) notice.innerHTML=calConnection(CAL.data);
  const results=[];
  let failed=false;
  try {
    for (const id of providers) {
      const name=id==='ms'?'Teams':'Google';
      const r=await api('/api/calendar/'+id+'/sync',{method:'POST',body:{}}).catch(()=>null);
      if (r?.ok) results.push(`${name} ${r.primary ?? r.count ?? 0}건`);
      else {
        failed=true;
        results.push(name+' '+(id==='google' && isGoogleTokenError(r)?'재인증 필요':'동기화 실패'));
      }
    }
    if(!silent) toast((failed?'':'동기화 완료 · ')+results.join(' · '),6000,failed?'danger':undefined);
    await loadCalendar();
  } finally {
    CAL.syncing=false;
    if(state.sel.kind!=='calendar')return;
    paintCalendar();
    if (restoreFocus && document.activeElement===document.body && state.sel.kind==='calendar')
      ($('[data-cal-connection] button') || $('.cal-top [data-cal=more]'))?.focus({preventScroll:true});
  }
}

async function calClick(e) {
  const sysTab = e.target.closest('[data-systab]');
  if (sysTab) return select({ kind: sysTab.dataset.systab });
  const jump = e.target.closest('[data-jump]');
  if (jump) {
    CAL.day = jump.dataset.jump;
    CAL.month = new Date(CAL.day.slice(0,7)+'-01T00:00:00');
    paintCalendar();
    $(`[data-jump="${CAL.day}"]`)?.focus({preventScroll:true});
    return;
  }
  const b = e.target.closest('[data-cal]');
  if (b) {
    const a = b.dataset.cal;
    if (['month','week','list'].includes(a)) { CAL.mode=a; return paintCalendar(); }
    if (a === 'prev' || a === 'next') {
      if (CAL.mode==='week') {
        CAL.day=calShift(CAL.day||todayStr(),a==='next'?7:-7);
        CAL.month=new Date(CAL.day.slice(0,7)+'-01T00:00:00');
        return paintCalendar();
      }
      CAL.month = new Date(CAL.month.getFullYear(), CAL.month.getMonth() + (a === 'next' ? 1 : -1), 1);
      CAL.day = ymd(CAL.month);
      paintCalendar();
      return $(`[data-cal="${a}"]`)?.focus({ preventScroll: true });
    }
    if (a === 'schedules') return select({ kind: 'schedules' });
    if (a === 'today' && b.getAttribute('aria-disabled') === 'true') return;
    if (a === 'today') { const d = new Date(); CAL.month = new Date(d.getFullYear(), d.getMonth(), 1); CAL.day = todayStr(); paintCalendar(); return $('[data-cal="today"]')?.focus({ preventScroll: true }); }
    if (a === 'addev') return calEventDialog({ date: CAL.day || todayStr() });
    if (a === 'addtask') return calTaskDialog(CAL.day || todayStr());
    if (a === 'more') {
      e.stopPropagation();
      const g = CAL.data?.google || {}, ms = CAL.data?.ms || {};
      const anyConn = g.connected || ms.connected;
      const ico = window.UI_ICO || {};
      return openMoreMenu(b, [
        anyConn && !CAL.syncing ? { label: '외부 캘린더 지금 동기화', icon: ico.refresh || '', onClick: () => calSyncAll() } : null,
        ...(CAL.data?.sources || []).map((s) => ({ label: `${s.label || s.id} 다시 읽기`, icon: ico.refresh || '', onClick: async () => { CAL.data = await api(`/api/calendar?refresh=${encodeURIComponent(s.id)}`).catch(() => CAL.data); paintCalendar(); } })),
        { label: `외부 캘린더 연동 관리${anyConn ? ` (${(ms.connected ? 1 : 0) + (g.connected ? 1 : 0)})` : ''}`, icon: ico.settings || '', onClick: () => calIntegrationsDrawer() },
      ]);
    }
    if (a === 'integrations') return calIntegrationsDrawer();
    if (a === 'reauth') {
      b.disabled=true;
      try { return await startGoogleCalendarAuth(); }
      finally { b.disabled=false; }
    }
    if (a === 'syncall') return calSyncAll();
    if (a === 'gsync' || a === 'mssync') return calSyncAll(a==='gsync'?'google':'ms');
  }
  const c = e.target.closest('[data-cit]');
  if (c) {
    const it = (window.__calItems || []).find((x) => x.id === c.dataset.cit);
    if (it) calOpenItem(it);
    return;
  }
  const more = e.target.closest('.cmore');
  if (more) return calDayList(more.dataset.cday);
  const day = e.target.closest('.cday');
  if (day) calSelectDay(day.dataset.cday);
}

function calSelectDay(ds) {
  CAL.day = ds;
  CAL.month = new Date(ds.slice(0,7) + '-01T00:00:00');
  paintCalendar();
  const button = $(`[data-cal-day="${ds}"]`);
  button?.focus({preventScroll:true});
  return button;
}

function calEntryWhen(it) {
  if (it.time) return `<b>${esc(it.time)}${it.end ? '–'+esc(it.end) : ''}</b> `;
  return it.endDate > it.date ? `<b>${esc(it.date.slice(5))} – ${esc(it.endDate.slice(5))}</b> ` : '';
}

function calOpenItem(it) {
  if (!it) return;
  if (it.kind === 'event') return calEventDialog(it);
  if (it.kind === 'task') return calTaskEditDialog(it);
  return calDetail(it);
}

function calDayList(ds) {
  const list = (window.__calItems || []).filter((x) => calContains(x,ds));
  const body = list.length
    ? list.map((it) => `<button type="button" class="crow" data-cit="${esc(it.id)}"><span class="cdot ${CAL_KIND[it.kind].cls}" aria-hidden="true"></span><span class="ct">${calEntryWhen(it)}${esc(it.title)} <span class="badge">${esc(CAL_KIND[it.kind].label)}</span></span></button>`).join('')
    : '<div class="empty">등록된 일정이 없습니다</div>';
  const d = openDrawer({ title: calDayLabel(ds), bodyHTML: body, width: 420, focus: true });
  d.addEventListener('click', (e) => {
    const c = e.target.closest('[data-cit]');
    if (c) { d.close(); calOpenItem(list.find((x) => x.id === c.dataset.cit)); }
  });
}

function calDetail(it) {
  const meta = [CAL_KIND[it.kind].label, `${calDayLabel(it.date)}${it.endDate > it.date ? " – "+calDayLabel(it.endDate,true) : ""}${it.time ? ' ' + it.time + (it.end ? '–' + it.end : '') : ''} (${dDay(it.date)})`, it.paper && it.kind !== 'milestone' ? it.paper : '', it.section && it.kind === 'task' ? it.section : '', it.who ? '@' + it.who : '', it.tags?.length ? '#' + it.tags.join(' #') : ''].filter(Boolean);
  const foot = it.kind === 'task'
    ? `<span class="cal-target" title="${esc(it.title)}">${esc(it.title)}</span><button class="primary" data-a="done">${it.done ? '완료 취소' : '완료 처리'}</button>`
    : it.kind === 'event'
      ? '<button class="danger ghost" data-a="del">삭제</button><span class="sp"></span><button class="primary" data-a="edit">수정</button>'
      : it.kind === 'gcal' && it.link ? `<a class="btnlike" href="${esc(it.link)}" target="_blank" rel="noopener">구글에서 열기</a>`
        : it.link ? `<a class="btnlike" href="${esc(it.link)}" target="_blank" rel="noopener">${esc(CAL_KIND[it.kind]?.label || '')}에서 열기</a>` : '';
  const body = `<div class="empty" style="padding:0">${meta.map(esc).join(' · ')}</div>${it.note ? `<div style="white-space:pre-wrap;margin-top:6px;line-height:1.55">${esc(it.note)}</div>` : ''}
    ${it.kind === 'milestone' ? '<div class="empty" style="padding:0">todo.md의 “일정” 줄에서 읽은 날짜입니다 (수정은 todo.md에서).</div>' : ''}`;
  const d = openDrawer({ title: it.title, bodyHTML: body, footerHTML: foot, width: 440, focus: true });
  d.classList.add('drw-compact','cal-detail');
  d.addEventListener('click', async (e) => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    try {
      if (a === 'done') {
        const btn = $('[data-a="done"]',d);
        if (btn.disabled) return;
        btn.disabled = true;
        try { await api('/api/calendar/task',{method:'POST', requireOk:true, body:{id:it.id,done:!it.done}}); }
        finally {btn.disabled=false;}
      }
      if (a === 'del') { if (!await confirmHubMessage(`“${it.title}” 일정을 삭제할까요?`)) return; await api('/api/calendar/event/delete', { method: 'POST', requireOk:true, body: { id: it.id } }); }
      if (a === 'edit') { d.close(); return calEventDialog(it); }
      d.close(); await loadCalendar(); paintCalendar();
    } catch (er) { toast(er.message, 6000, 'danger'); }
  });
}

function calIntegrationsDrawer() {
  const g = CAL.data?.google || {}, ms = CAL.data?.ms || {};
  const ico = window.UI_ICO || {};
  const calLoc = document.documentElement.lang === 'en' ? 'en-US' : 'ko-KR';
  const auth=isGoogleTokenError(g);
  const warn=auth || g.error;
  const body = `
    <div class="rcard">
      <div class="uh"><b>Microsoft Teams / Outlook (ICS)</b><span class="badge${ms.error?' warn':''}">${ms.error?'동기화 실패':ms.connected ? `연결됨 · ${ms.count || 0}건` : '미연결'}</span></div>
      <div>읽기 전용 · Outlook의 일정을 Hub에 표시합니다.</div>
      <div class="empty" style="padding:0">${ms.connected ? `${esc(ms.label || 'Teams')} · 마지막 성공 ${ms.lastSync ? new Date(ms.lastSync).toLocaleString(calLoc) : '없음'}` : 'Outlook 웹의 공유 캘린더 ICS 링크를 연결해 Teams 일정을 함께 표시합니다 (읽기 전용).'}</div>
      <div class="row" style="margin-top:4px">
        ${ms.connected ? `<button data-ci="mssync">${ico.refresh || ''} 지금 동기화</button><button data-ci="mssetup">설정 변경 / 해제</button>` : '<button class="primary" data-ci="mssetup">Teams ICS 연결</button>'}
      </div>
    </div>
    <div class="rcard">
      <div class="uh"><b>Google 캘린더</b><span class="badge${warn ? ' warn' : ''}">${auth ? '재인증 필요' : g.error ? '동기화 실패' : g.connected ? '연결됨' : g.configured ? '인증 대기' : '미설정'}</span></div>
      <div>기본 캘린더는 읽기 전용입니다. Hub 일정·마감·마일스톤은 Google의 Agent CLI Hub 캘린더에 추가·수정·삭제됩니다.</div>
      <div class="empty" style="padding:0">${auth ? `Google 계정에 다시 로그인해 주세요.${g.lastSync ? ` · 마지막 성공 ${new Date(g.lastSync).toLocaleString(calLoc)}` : ""}` : g.connected ? `${esc(g.account || '')} · 마지막 성공 ${g.lastSync ? new Date(g.lastSync).toLocaleString(calLoc) : '없음'}` : 'OAuth 클라이언트 설정 후 허브 일정과 Google 캘린더를 동기화합니다.'}</div>
      <div class="row" style="margin-top:4px;gap:6px;flex-wrap:wrap">
        ${!g.configured
          ? '<button data-ci="gsetup">연결 안내</button>'
          : !g.connected
            ? '<button class="primary" data-ci="gauth">구글 계정 연결</button>'
            : auth
              ? `<button class="primary" data-ci="gauth">구글 다시 인증</button>`
              : `<button data-ci="gsync">${ico.refresh || ''} 지금 동기화</button><button class="ghost" data-ci="gauth">다시 인증</button>`}
      </div>
    </div>`;
  const d = openDrawer({ title: '외부 캘린더 연동 관리', bodyHTML: body, width: 460 });
  d.addEventListener('click', async (e) => {
    const ci = e.target.closest('[data-ci]')?.dataset.ci; if (!ci) return;
    if (ci === 'mssetup') { d.close(); return calMsSetup(); }
    if (ci === 'gsetup') { d.close(); return calGoogleSetup(); }
    if (ci === 'gsync' || ci === 'mssync') {
      d.close();
      return calSyncAll(ci==='gsync'?'google':'ms');
    }
    if (ci === 'gauth') {
      d.close(); return void startGoogleCalendarAuth();
    }
  });
}

function calEventDialog(ev) {
  const isEdit = Boolean(ev.id);
  const body = `<form id="calEvForm" style="display:flex;flex-direction:column;gap:10px">
    <label>제목<br><input id="ceT" style="width:100%" value="${esc(ev.title || '')}" placeholder="예: 서버 설치" required></label>
    <label>날짜<input id="ceD" type="date" value="${esc(ev.date || todayStr())}" required></label>
    <label class="cal-allday"><input id="ceAll" type="checkbox" ${ev.time ? '' : 'checked'}> 종일</label>
    ${CAL.data?.supportsEndDate ? `<label>종료일 (선택)<input id="ceUntil" type="date" value="${esc(ev.endDate || '')}" data-error="calEvErr"></label>` : ''}
    <div class="cal-times"><label>시작<input id="ceS" type="time" required value="${esc(ev.time || '')}"></label>
      <label>끝 (선택)<input id="ceE" type="time" value="${esc(ev.end || '')}" data-error="calEvErr"></label></div>
    <div class="err" id="calEvErr" data-cal-error role="alert" hidden></div>
    <label>메모<br><textarea id="ceN" rows="3" style="width:100%">${esc(ev.note || '')}</textarea></label>
    <div class="empty" style="padding:0">마감이 있는 할 일은 “＋ 할 일”로 넣으면 todo.md에 들어가 다른 세션·위젯과 같이 관리됩니다.</div></form>`;
  const foot = `${isEdit ? '<button type="button" class="danger ghost" data-del>삭제</button><span class="sp"></span>' : ''}<button type="button" data-drw-close>취소</button><button type="button" class="primary" data-ok>저장</button>`;
  const d = openDrawer({ title: isEdit ? '일정 수정' : '새 일정', bodyHTML: body, footerHTML: foot, width: 440 });
  d.classList.add('drw-compact');
  const form = $('#calEvForm', d), okBtn = $('[data-ok]', d), delBtn = $('[data-del]', d);
  const dateInput = $('#ceD', d), allDay = $('#ceAll', d), start = $('#ceS', d), finish = $('#ceE', d), error = $('[data-cal-error]', d);
  const until = $('#ceUntil', d);
  function syncAriaError(el, msg) {
    if (!el) return;
    el.setCustomValidity(msg);
    el.setAttribute('aria-invalid', msg ? 'true' : 'false');
    if (msg) el.setAttribute('aria-describedby', 'calEvErr');
    else el.removeAttribute('aria-describedby');
  }
  function validate() {
    if (until) {
      until.disabled = until.parentElement.hidden = !allDay.checked;
      until.min = dateInput.value;
    }
    start.disabled = finish.disabled = allDay.checked;
    $('.cal-times', d).hidden = allDay.checked;
    const badDate = allDay.checked && until && until.value && dateInput.value && until.value < dateInput.value;
    const badTime = !allDay.checked && start.value && finish.value && finish.value <= start.value;
    const msg = badDate
      ? '종료일은 시작일보다 빠를 수 없습니다.'
      : badTime
        ? '종료 시각은 시작 시각보다 늦어야 합니다.'
        : '';
    error.textContent = msg;
    error.hidden = !msg;
    syncAriaError(until, badDate ? msg : '');
    syncAriaError(finish, badTime ? msg : '');
    return { valid: !msg, firstInvalid: badDate ? until : badTime ? finish : null };
  }
  form.addEventListener('input', validate);
  form.addEventListener('change', validate);
  validate();
  $('#ceT', d).focus();
  if (delBtn) {
    delBtn.onclick = async () => {
      if (delBtn.disabled || okBtn.disabled) return;
      if (!await confirmHubMessage(`“${ev.title}” 일정을 삭제할까요?`)) return;
      delBtn.disabled = okBtn.disabled = true;
      try {
        await api('/api/calendar/event/delete', { method: 'POST', requireOk: true, body: { id: ev.id } });
        d.close();
        await loadCalendar();
        if (state.sel.kind === 'calendar') paintCalendar('삭제했습니다');
        else toast('삭제했습니다');
      } catch (er) {
        toast(er.message, 6000, 'danger');
      } finally {
        if (d.isConnected) delBtn.disabled = okBtn.disabled = false;
      }
    };
  }
  const submit = async () => {
    if (okBtn.disabled) return;
    const check = validate();
    if (!check.valid) {
      check.firstInvalid?.focus();
      form.reportValidity();
      return;
    }
    if (!form.reportValidity()) return;
    const title = $('#ceT', d).value.trim(), date = dateInput.value;
    const time = allDay.checked ? null : start.value, end = allDay.checked ? null : finish.value || null;
    if (!title) { toast('일정 제목을 입력하세요', 3000, 'danger'); return $('#ceT', d).focus(); }
    okBtn.disabled = true;
    try {
      const payload = { event: { id: ev.id, title, date, time, end, endDate: allDay.checked && until?.value || null, note: $('#ceN', d).value.trim() } };
      const r = await api('/api/calendar/event', { method: 'POST', body: payload }).catch((er) => ({ error: er.message }));
      if (r.error) return toast(r.error, 6000, 'danger');
      d.close();
      CAL.day = date; CAL.month = new Date(date.slice(0, 7) + '-01T00:00:00');
      await loadCalendar();
      if (state.sel.kind === 'calendar') paintCalendar('저장했습니다');
      else toast('저장했습니다');
    } finally { if (d.isConnected) okBtn.disabled = false; }
  };
  form.onsubmit = (e) => { e.preventDefault(); submit(); };
  okBtn.onclick = submit;
}

function calBindTaskTags(form, tagField) {
  const readTags = () => [...new Set(tagField.value.split(/[\s,，]+/).map(t => t.replace(/^#+/, '')).filter(Boolean))];
  form.querySelectorAll('[data-tag]').forEach(b => {
    b.onclick = () => {
      const tags = readTags();
      if (!tags.includes(b.dataset.tag)) tags.push(b.dataset.tag);
      tagField.value = tags.join(', ') + ', ';
      tagField.focus();
    };
  });
  return readTags;
}

function calTaskDialog(date, { title = '', tags = '' } = {}) {
  const recentTags = [...new Set([...(CAL.data?.items || [])].reverse().flatMap(x => x.tags || []))].slice(0, 6);
  const body = `<form id="calTaskForm" style="display:flex;flex-direction:column;gap:10px">
    <label>할 일<br><input id="ctT" style="width:100%" value="${esc(title)}" placeholder="예: 서버 설치 전 랙 공간 확인" required></label>
    <label>마감<input id="ctD" type="date" value="${esc(date)}" required></label>
    <label>태그 (선택)<input id="ctG" value="${esc(tags)}" placeholder="쉼표 또는 공백으로 구분"></label>
    ${recentTags.length ? `<div class="cal-tags">${recentTags.map(tag => `<button type="button" class="btn-sm ghost" data-tag="${esc(tag)}">#${esc(tag)}</button>`).join('')}</div>` : ''}
    <div class="empty" style="padding:0">할 일 목록(todo.md)에 마감일과 함께 추가됩니다.</div></form>`;
  const d = openDrawer({ title: '할 일 추가', bodyHTML: body, footerHTML: '<button type="button" data-drw-close>취소</button><button type="button" class="primary" data-ok>추가</button>', width: 440 });
  d.classList.add('drw-compact');
  const form = $('#calTaskForm', d), okBtn = $('[data-ok]', d);
  const readTags = calBindTaskTags(form, $('#ctG', d));
  $('#ctT', d).focus();
  const submit = async () => {
    if (okBtn.disabled) return;
    if (!form.reportValidity()) return;
    const title = $('#ctT', d).value.trim();
    if (!title) { toast('할 일 내용을 입력하세요', 3000, 'danger'); return $('#ctT', d).focus(); }
    okBtn.disabled = true;
    try {
      const r = await api('/api/calendar/task/add', { method: 'POST', body: { title, date: $('#ctD', d).value, tags: readTags() } }).catch((er) => ({ error: er.message }));
      if (r.error) return toast(r.error, 6000, 'danger');
      const due = $('#ctD', d).value;
      d.close();
      await loadCalendar();
      if (state.sel.kind === 'calendar') {
        CAL.day = due; CAL.month = new Date(due.slice(0, 7) + '-01T00:00:00');
        paintCalendar('todo.md에 추가했습니다');
      } else toast('todo.md에 추가했습니다');
    } finally { if (d.isConnected) okBtn.disabled = false; }
  };
  form.onsubmit = (e) => { e.preventDefault(); submit(); };
  okBtn.onclick = submit;
}

function calTaskEditDialog(it) {
  const recentTags = [...new Set([...(CAL.data?.items || [])].reverse().flatMap(x => x.tags || []))].slice(0, 6);
  const metaParts = [it.section || '', it.who ? '@' + it.who : '', it.date ? dDay(it.date) : ''].filter(Boolean);
  const statusBadge = `<span class="badge ${it.done ? 'ok' : ''}">${it.done ? '☑ 완료됨' : '☐ 미완료'}</span>`;
  const body = `<form id="calTaskForm" style="display:flex;flex-direction:column;gap:10px">
    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">${statusBadge}${metaParts.length ? `<span class="empty" style="padding:0">${metaParts.map(esc).join(' · ')}</span>` : ''}</div>
    <label>할 일<br><input id="ctT" style="width:100%" value="${esc(it.title || '')}" placeholder="할 일 내용" required></label>
    <label>마감<input id="ctD" type="date" value="${esc(it.date || todayStr())}" required></label>
    <label>태그 (선택)<input id="ctG" value="${esc((it.tags || []).join(', '))}" placeholder="쉼표 또는 공백으로 구분"></label>
    ${recentTags.length ? `<div class="cal-tags">${recentTags.map(tag => `<button type="button" class="btn-sm ghost" data-tag="${esc(tag)}">#${esc(tag)}</button>`).join('')}</div>` : ''}
    <div class="err" data-cal-error role="alert" hidden></div>
    ${it.note ? `<div class="empty" style="padding:0;white-space:pre-wrap;line-height:1.5">${esc(it.note)}</div>` : ''}
    <div class="empty" style="padding:0">todo.md의 항목을 직접 수정·완료·삭제합니다.</div></form>`;
  const foot = `<button type="button" class="danger ghost" data-del>삭제</button><button type="button" data-done>${it.done ? '완료 취소' : '완료 처리'}</button><span class="sp"></span><button type="button" data-drw-close>취소</button><button type="button" class="primary" data-ok>저장</button>`;
  const d = openDrawer({ title: '할 일 수정', bodyHTML: body, footerHTML: foot, width: 460 });
  d.classList.add('drw-compact');
  const form = $('#calTaskForm', d);
  const okBtn = $('[data-ok]', d), doneBtn = $('[data-done]', d), delBtn = $('[data-del]', d);
  const error = $('[data-cal-error]', d);
  const readTags = calBindTaskTags(form, $('#ctG', d));
  const setBusy = (v) => { okBtn.disabled = doneBtn.disabled = delBtn.disabled = v; };
  const finish = async (due, msg) => {
    d.close();
    await loadCalendar();
    if (state.sel.kind === 'calendar') {
      if (due) { CAL.day = due; CAL.month = new Date(due.slice(0, 7) + '-01T00:00:00'); }
      paintCalendar(msg);
    } else toast(msg);
  };
  $('#ctT', d).focus();
  doneBtn.onclick = async () => {
    if (doneBtn.disabled) return;
    setBusy(true);
    try {
      await api('/api/calendar/task', { method: 'POST', requireOk: true, body: { id: it.id, done: !it.done } });
      await finish(it.date, it.done ? '완료 취소했습니다' : '완료 처리했습니다');
    } catch (er) {
      error.textContent = er.message;
      error.hidden = false;
      toast(er.message, 6000, 'danger');
    } finally { if (d.isConnected) setBusy(false); }
  };
  delBtn.onclick = async () => {
    if (delBtn.disabled) return;
    if (!await confirmHubMessage(`“${it.title}” 할 일을 삭제할까요?`)) return;
    setBusy(true);
    try {
      await api('/api/calendar/task', { method: 'POST', requireOk: true, body: { id: it.id, action: 'delete' } });
      await finish(null, '삭제했습니다');
    } catch (er) {
      error.textContent = er.message;
      error.hidden = false;
      toast(er.message, 6000, 'danger');
    } finally { if (d.isConnected) setBusy(false); }
  };
  const submit = async () => {
    if (okBtn.disabled) return;
    error.hidden = true;
    error.textContent = '';
    const title = $('#ctT', d).value.trim(), date = $('#ctD', d).value;
    if (!title) {
      error.textContent = '할 일 내용을 입력하세요.';
      error.hidden = false;
      return $('#ctT', d).focus();
    }
    if (!form.reportValidity()) return;
    setBusy(true);
    try {
      await api('/api/calendar/task', { method: 'POST', requireOk: true, body: { id: it.id, action: 'edit', title, date, tags: readTags() } });
      await finish(date, '저장했습니다');
    } catch (er) {
      error.textContent = er.message;
      error.hidden = false;
      toast(er.message, 6000, 'danger');
    } finally { if (d.isConnected) setBusy(false); }
  };
  form.onsubmit = (e) => { e.preventDefault(); submit(); };
  okBtn.onclick = submit;
}

function calGoogleSetup() {
  const body = `<div>구글은 앱마다 “OAuth 클라이언트”가 있어야 캘린더에 쓸 수 있습니다. 계정 주인만 만들 수 있어서 한 번만 해 주세요 (5분).</div>
    <ol style="line-height:1.7;padding-left:20px;margin:4px 0">
      <li><a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener">Google Cloud 콘솔</a>에 <b>${esc(CAL.data?.google?.hint || '연결할 계정')}</b>으로 로그인 → 새 프로젝트 (이름 자유, 예: claude-hub)</li>
      <li><a href="https://console.cloud.google.com/apis/library/calendar-json.googleapis.com" target="_blank" rel="noopener">Google Calendar API</a> → <b>사용</b></li>
      <li><a href="https://console.cloud.google.com/auth/overview" target="_blank" rel="noopener">OAuth 동의 화면</a> → 시작하기 → 앱 이름 아무거나 · 대상 <b>외부</b> → 만든 뒤 <b>대상 → 테스트 사용자</b>에 그 계정 추가</li>
      <li><a href="https://console.cloud.google.com/auth/clients" target="_blank" rel="noopener">클라이언트</a> → 클라이언트 만들기 → 유형 <b>데스크톱 앱</b> → 만들기 → <b>JSON 다운로드</b></li>
      <li>받은 파일을 <span class="mono">&lt;config secretsDir, 기본 hub\\data\\secrets&gt;\\google-oauth-client.json</span> 이름으로 저장 → 이 화면을 새로고침 → <b>구글 계정 연결</b></li>
    </ol>
    <div class="empty" style="padding:0">연결하면 허브의 할 일 마감·마일스톤·일정이 구글에 새로 생기는 “Agent CLI Hub” 캘린더로 들어가고(기존 캘린더는 건드리지 않음), 구글 기본 캘린더의 일정도 여기 함께 보입니다.</div>`;
  openDrawer({ title: '구글 캘린더 연결 (처음 한 번)', bodyHTML: body, width: 520 });
}

function calMsSetup() {
  const ms = CAL.data?.ms || {};
  const body = `<form id="calMsForm" style="display:flex;flex-direction:column;gap:10px">
    <div class="empty" style="padding:0">Outlook 웹 → 설정 → 캘린더 → 공유 캘린더 → 캘린더 게시에서 복사한 <b>ICS 링크</b>를 넣으면 Teams 일정이 읽기 전용으로 함께 표시됩니다.</div>
    <label>표시 이름<br><input id="msLbl" style="width:100%" value="${esc(ms.label || 'Teams')}"></label>
    <label>ICS URL<br><input id="msUrl" style="width:100%" value="${esc(ms.url || '')}" placeholder="https://outlook.office365.com/owa/calendar/.../calendar.ics"></label>
    ${ms.connected && !ms.url ? '<div class="ums">보안상 기존 ICS URL은 표시되지 않습니다. URL 변경 시 새 링크를 입력하세요.</div>' : ''}</form>`;
  const foot = `${ms.connected ? '<button class="danger ghost" data-del>연결 해제</button><span class="sp"></span>' : ''}<button data-drw-close>취소</button><button class="primary" data-ok>연결 및 동기화</button>`;
  const d = openDrawer({ title: 'Microsoft Teams / Outlook 캘린더 연결 (ICS)', bodyHTML: body, footerHTML: foot, width: 460 });
  const okBtn = $('[data-ok]', d);
  const submit = async () => {
    if (okBtn.disabled) return;
    const url = $('#msUrl', d).value.trim(), label = $('#msLbl', d).value.trim() || 'Teams';
    if (!url) return toast('ICS URL을 입력하세요', 4000, 'danger');
    okBtn.disabled = true;
    try {
      const r = await api('/api/calendar/ms/connect', { method: 'POST', body: { url, label } }).catch((er) => ({ error: er.message }));
      if (!r.ok) return toast(r.error || '연결 실패', 7000, 'danger');
      d.close(); toast(`Teams 캘린더 연결됨 (${r.count}건)`); await loadCalendar(); paintCalendar();
    } finally { if (d.isConnected) okBtn.disabled = false; }
  };
  $('#calMsForm', d).onsubmit = (e) => { e.preventDefault(); submit(); };
  d.addEventListener('click', async (e) => {
    if (e.target.closest('[data-del]')) {
      if (!await confirmHubMessage('Teams 캘린더 연결을 해제할까요?')) return;
      await api('/api/calendar/ms/disconnect', { method: 'POST', body: {} });
      d.close(); toast('Teams 캘린더 연결 해제됨'); await loadCalendar(); return paintCalendar();
    }
    if (e.target.closest('[data-ok]')) submit();
  });
}
