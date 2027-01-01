const scheduleEvents = { file:'폴더에 파일 추가', succeeded:'스케줄 성공', failed:'스케줄·앱 실패', agent:'에이전트 응답 완료', gpu:'GPU 작업 성공', error:'Hub 서버 오류', issues:'저장소 새 이슈', mrs:'GitLab 새 MR', chbook:'CHBook 후속 요청 수신' };

const SCHEDULE_BLUEPRINTS = [
  {
    id: 'morning-check',
    name: '아침 점검',
    expression: '0 9 * * *',
    cadence: '매일 09:00',
    prompt: '오늘 진행할 작업, 보류 중인 이슈, 최근 오류 로그를 요약하고 우선순위를 정리해 주세요.',
  },
  {
    id: 'daily-summary',
    name: '일일 요약',
    expression: '0 18 * * 1-5',
    cadence: '평일 18:00',
    prompt: '오늘 완료한 변경 사항, 남은 할 일, 내일 이어서 볼 항목을 간결하게 요약해 주세요.',
  },
  {
    id: 'weekly-cleanup',
    name: '주간 정리',
    expression: '0 10 * * 1',
    cadence: '매주 월 10:00',
    prompt: '지난 주 완료 작업과 오래된 미처리 항목을 정리하고 이번 주 점검 대상을 제안해 주세요.',
  },
  {
    id: 'hourly-health',
    name: '매시간 헬스체크',
    expression: '0 * * * *',
    cadence: '매시간 정각',
    prompt: '서비스 상태, 최근 실패·경고 로그, 리소스 사용량 이상 여부를 간단히 확인해 주세요.',
  },
  {
    id: 'weekday-report',
    name: '평일 퇴근 전 리포트',
    expression: '30 17 * * 1-5',
    cadence: '평일 17:30',
    prompt: '퇴근 전 확인이 필요한 진행 중 작업, 실패한 빌드/테스트, 후속 조치 목록을 리포트로 작성해 주세요.',
  },
];

function scheduleLiveTerm(t) {
  return t.exited===null && t.sessionId && !t.operator && !t.remoteRun && !t.hibernation &&
    ['claude','agy','codex'].includes(t.agent);
}

function scheduleAgentSources(liveOnly = false) {
  const sessions=new Map(), repeated=new Set();
  for(const t of state.terms||[]){
    if(liveOnly && !scheduleLiveTerm(t))continue;
    if(liveOnly && sessions.has(t.sessionId))repeated.add(t.sessionId);
    if(!t.sessionId || t.exited!==null || !['claude','agy','codex'].includes(t.agent))continue;
    sessions.set(t.sessionId,providerName(t.agent)+' · '+(t.title||t.sessionId));
  }
  if(liveOnly)return [...sessions].filter(([sid])=>!repeated.has(sid));
  for(const r of visibleRecentSessions()){
    if(!r.structured || !r.sessionId?.startsWith('chat-') || sessions.has(r.sessionId))continue;
    sessions.set(r.sessionId,'API · '+providerName(r.agent)+' · '+(r.title || r.sessionId));
  }
  return [...sessions];
}

function scheduleTriggerFields() {
  const days = [['1', '월'], ['2', '화'], ['3', '수'], ['4', '목'], ['5', '금'], ['6', '토'], ['0', '일']];
  return `<fieldset><legend>실행 주기</legend>
    <div class="sch-grid-2">
      <label>주기 유형 <select name="kind"><option value="interval">간격 반복</option><option value="cron">특정 요일 · 시각 (Cron)</option><option value="event">이벤트 발생</option></select></label>
      <label>빠른 프리셋 <select name="preset">
        <option value="">직접 입력</option>
        <option data-kind="interval" value="5">5분마다</option>
        <option data-kind="interval" value="15">15분마다</option>
        <option data-kind="interval" value="30">30분마다</option>
        <option data-kind="interval" value="60">매시간 (60분)</option>
        <option data-kind="interval" value="360">6시간마다</option>
        <option data-kind="interval" value="1440">매일 (24시간마다)</option>
        <option data-kind="cron" value="0 9 * * *">매일 09:00</option>
        <option data-kind="cron" value="0 9 * * 1-5">평일 09:00</option>
        <option data-kind="cron" value="0 9,18 * * 1-5">평일 09:00 · 18:00</option>
        <option data-kind="cron" value="0 9 * * 0,6">주말 09:00</option>
        <option data-kind="cron" value="0 18 * * 1-5">평일 18:00</option>
        <option data-kind="cron" value="0 9 * * 1">매주 월요일 09:00</option>
        <option data-kind="cron" value="0 9 1 * *">매월 1일 09:00</option>
      </select></label>
    </div>
    <div data-event-fields hidden>
      <label>발생 조건<select name="eventType">${Object.entries(scheduleEvents).map(([k,v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      <label>감시 폴더<input name="eventFolder" required maxlength="512" placeholder="로컬 절대 경로"></label>
      <label>선행 작업 또는 프로젝트<select name="eventSource" required></select></label>
      <p class="sch-help" data-event-help role="status"></p>
    </div>
    <div class="sch-visual-builder" data-sch-cron-builder hidden>
      <div class="sch-visual-row">
        <span class="sch-help" style="font-weight:600">간편 설정</span>
        <label>시 <input name="clockHour" type="number" min="0" max="23" required></label>
        <label>분 <input name="clockMinute" type="number" min="0" max="59" required></label>
        <div class="sch-weekdays" role="group" aria-label="실행 요일">
          ${days.map(([v, l]) => `<button type="button" class="sch-day-chip" data-sch-dow="${v}" aria-pressed="false">${l}</button>`).join('')}
        </div>
      </div>
      <p class="sch-help">시각과 요일을 고르면 아래 Cron 식이 자동으로 채워집니다. 요일을 모두 해제하면 매일 실행됩니다.</p>
    </div>
    <input name="everyMinutes" type="hidden">
    <div class="sch-grid-2" data-sch-interval>
      <label>반복 간격 (시간) <input name="intervalHours" type="number" min="0" max="168" required></label>
      <label>반복 간격 (분) <input name="intervalMinutes" type="number" min="0" max="59" required></label>
    </div>
    <details class="sch-expression"><summary>Cron 식 직접 입력</summary>
      <label>Cron <input name="expression" placeholder="0 9 * * 1-5" required></label></details>
      <label>시간대 (IANA) <input name="timeZone" list="schTzList" placeholder="Asia/Seoul" required></label>
      <datalist id="schTzList">
        <option value="Asia/Seoul"><option value="UTC"><option value="Asia/Tokyo">
        <option value="America/New_York"><option value="America/Los_Angeles"><option value="Europe/London">
      </datalist>
    <div class="sch-preview-row">
      <button type="button" class="btn-sm" name="preview">다음 5회 보기</button>
    </div>
    <div role="status" data-schedule-preview></div>
  </fieldset>`;
}

function schedulePredecessors(schedules, editing) {
  const blocked = new Set(editing ? [editing] : []);
  for (const id of blocked) {
    for (const row of schedules) {
      if (['succeeded','failed'].includes(row.trigger.event) && row.trigger.target === id) blocked.add(row.id);
    }
  }
  return schedules.filter(row => row.state !== 'archived' && !blocked.has(row.id));
}

function bindScheduleTrigger(form, existing, schedules, editing, liveOnly = false) {
  const { eventType, eventFolder, eventSource } = form.elements;
  if(liveOnly){
    const option=eventType.querySelector('[value="error"]');
    option.disabled=true;
    option.text+=' (지원 안 함)';
  }
  eventType.value = existing?.event || 'file';
  eventFolder.value = existing?.event === 'file' ? existing.target : '';
  let loading, sourceType;
  async function eventFields(enabled) {
    eventType.disabled = !enabled;
    const type = eventType.value;
    const follow = ['succeeded','failed'].includes(type);
    const help = $('[data-event-help]',form);
    help.textContent = follow ? '활성화 후 조건에 맞는 선행 실행마다 한 번씩 연결합니다.'
      : '활성화 이후 발생한 이벤트만 실행합니다. 한 번에 감지한 항목은 묶어서 전달합니다.';
    $('[data-event-fields]',form).hidden = !enabled;
    eventFolder.closest('label').hidden = eventFolder.disabled = !enabled || type !== 'file';
    eventSource.closest('label').hidden = eventSource.disabled = !enabled || !['succeeded','failed','agent','issues','mrs'].includes(type);
    if (eventSource.disabled) {
      if (type==='file') help.textContent='이 폴더에 새 파일이 추가되면 실행합니다.';
      if (liveOnly && type==='error') help.textContent='Hub 서버 오류 감지를 지원하지 않습니다. 다른 발생 조건이나 실행 주기를 선택하세요.';
      return;
    }
    if (follow && !schedules) {
      eventSource.replaceChildren(new Option('스케줄 불러오는 중…',''));
      try {
        loading ??= scheduleRequest();
        schedules = (await loading).items;
      } catch (cause) {
        loading = null;
        if (type === eventType.value) {
          eventSource.replaceChildren(new Option('선택하세요',''));
          help.textContent = cause.message;
        }
        return;
      }
      if (type !== eventType.value || eventSource.disabled) return;
    }
    const keep = follow && ['succeeded','failed'].includes(sourceType) && eventSource.value;
    sourceType = type;
    const choices = ['issues','mrs'].includes(type) ? (state.projects || []).map(p=>[p.id,p.name || p.title || p.id])
      : type === 'agent' ? scheduleAgentSources(liveOnly)
      : schedulePredecessors(schedules, editing).map(s => [s.id, s.name + (s.state === 'paused' ? ' · 일시정지됨' : '')]);
    if (follow && !choices.length) help.textContent = '연결할 수 있는 선행 스케줄이 없습니다.';
    if(liveOnly && type==='agent')help.textContent=choices.length ?
      '실행 대상과 다른 열린 세션을 선택하세요. 이 세션의 응답이 완료되면 실행합니다.'
      : '감시할 세션이 없습니다. Codex, Claude 또는 Antigravity 세션을 열고 다시 선택하세요.';
    eventSource.replaceChildren(new Option('선택하세요', ''));
    for (const [id,label] of choices) eventSource.add(new Option(label, id));
    if (keep) eventSource.value = keep;
    else if(existing?.event===type){
      if(type==='agent' && !choices.some(([id])=>id===existing.target)){
        const stale=new Option(liveOnly?'이전 연결 · '+existing.target:existing.target,existing.target);
        stale.disabled=liveOnly;
        eventSource.add(stale);
        if(liveOnly)help.textContent='이전 감시 세션에 연결할 수 없습니다. 현재 열려 있는 세션을 다시 선택하세요.';
      }
      eventSource.value=existing.target;
    }
    form.dispatchEvent(new Event('schedule-summary'));
  }
  eventType.onchange = () => eventFields(true);
  eventSource.onchange = () => {
    if (liveOnly && eventType.value==='agent' && eventSource.value)
      $('[data-event-help]',form).textContent='실행 대상과 다른 열린 세션을 선택하세요. 이 세션의 응답이 완료되면 실행합니다.';
  };
  const { kind, everyMinutes, intervalHours, intervalMinutes, clockHour, clockMinute, expression, timeZone, preset, preview } = form.elements;
  const output = $('[data-schedule-preview]', form);
  const builder = $('[data-sch-cron-builder]', form);
  const intervalInputs = $('[data-sch-interval]', form);
  const dowBtns = [...form.querySelectorAll('[data-sch-dow]')];
  kind.value = existing?.kind || 'interval';
  const setIntervalFields = value => {
    intervalHours.value = Math.floor(value / 60);
    intervalMinutes.value = value % 60;
    intervalMinutes.setCustomValidity('');
    everyMinutes.value = value;
  };
  setIntervalFields(existing?.everyMinutes ?? 60);
  expression.value = existing?.expression ?? '0 9 * * *';
  timeZone.value = existing?.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? 'UTC';
  let generation = 0, timer;

  const read = () => kind.value === 'event' ? { kind:'event', event:eventType.value, target:eventType.value === 'file' ? eventFolder.value.trim() : eventSource.disabled ? '' : eventSource.value } : kind.value === 'interval'
    ? { kind: 'interval', everyMinutes: Number(everyMinutes.value) }
    : { kind: 'cron', expression: expression.value.trim(), timeZone: timeZone.value.trim() };

  const syncBuilderFromCron = () => {
    const parts = expression.value.trim().split(/\s+/);
    const simple = parts.length === 5 && /^\d+$/.test(parts[0]) && /^\d+$/.test(parts[1]) && parts[2] === '*' && parts[3] === '*'
      && /^(?:\*|1-5|[0-6](?:,[0-6])*)$/.test(parts[4]);
    if (builder) builder.hidden = !simple;
    clockHour.disabled = clockMinute.disabled = !simple;
    if (!simple) { expression.closest('details').open=true; return; }
    clockHour.value = Number(parts[1]);
    clockMinute.value = Number(parts[0]);
    const dow = parts[4];
    const active = new Set();
    if (dow === '1-5') ['1', '2', '3', '4', '5'].forEach(d => active.add(d));
    else if (dow !== '*') dow.split(',').forEach(d => active.add(d.trim()));
    for (const b of dowBtns) {
      const on = active.has(b.dataset.schDow);
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    }
  };
  const applyBuilderToCron = () => {
    if (!clockHour.checkValidity() || !clockMinute.checkValidity()) return;
    const selected = dowBtns.filter(b => b.classList.contains('on')).map(b => b.dataset.schDow);
    const dowExpr = !selected.length || selected.length === 7 ? '*'
      : selected.join(',') === '1,2,3,4,5' ? '1-5' : selected.join(',');
    expression.value = `${clockMinute.valueAsNumber} ${clockHour.valueAsNumber} * * ${dowExpr}`;
    sync();
  };
  clockHour.oninput = clockMinute.oninput = () => {
    generation++; clearTimeout(timer);
    publish('시각 설정 중…');
  };
  clockHour.onchange = clockMinute.onchange = applyBuilderToCron;
  for (const b of dowBtns) {
    b.onclick = () => {
      const next = !b.classList.contains('on');
      b.classList.toggle('on', next);
      b.setAttribute('aria-pressed', String(next));
      applyBuilderToCron();
    };
  }

  function sync() {
    generation++;
    const interval = kind.value === 'interval';
    intervalInputs.hidden = !interval;
    intervalHours.disabled = intervalMinutes.disabled = !interval;
    const event = kind.value === 'event';
    eventFields(event);
    preset.closest('label').hidden = preview.disabled = preview.hidden = event;
    if ((interval || event) && builder) builder.hidden = clockHour.disabled = clockMinute.disabled = true;
    for (const input of [expression, timeZone]) {
      input.disabled = interval || event;
      input.closest('label').hidden = input.disabled;
    }
    const value = kind.value === 'interval' ? everyMinutes.value : expression.value;
    preset.value = [...preset.options].some(option => option.dataset.kind === kind.value && option.value === value) ? value : '';
    expression.closest('details').hidden = kind.value !== 'cron';
    if (kind.value === 'cron') syncBuilderFromCron();
    queuePreview();
  }
  kind.onchange = sync;
  expression.oninput = timeZone.oninput = sync;
  intervalHours.oninput = intervalMinutes.oninput = () => {
    const total = intervalHours.valueAsNumber * 60 + intervalMinutes.valueAsNumber;
    intervalMinutes.setCustomValidity(Number.isFinite(total) && (total < 1 || total > 10080)
      ? '반복 간격은 1분에서 168시간 사이로 입력하세요.' : '');
    everyMinutes.value = Number.isFinite(total) ? total : '';
    sync();
  };
  preset.onchange = () => {
    if (!preset.value) {
      if(kind.value==='cron') expression.closest('details').open=true;
      return (kind.value === 'interval' ? intervalHours : expression).focus();
    }
    const value = preset.value;
    kind.value = preset.selectedOptions[0].dataset.kind;
    if (kind.value === 'interval') setIntervalFields(Number(value));
    else expression.value = value;
    sync();
  };
  const publish = (label, rows = [], showCaption = false) => {
    preview.dataset.first = label;
    output.replaceChildren();
    if (rows.length) {
      if (showCaption) {
        const caption = document.createElement('p');
        caption.className = 'sch-preview-caption';
        caption.textContent = `다음 실행 예상 (${rows.length}회)`;
        output.append(caption);
      }
      const list = document.createElement('ol');
      list.className = 'sch-preview-list';
      rows.forEach(value => {
        const li = document.createElement('li');
        li.textContent = value;
        list.append(li);
      });
      output.append(list);
    } else output.textContent = label;
    form.dispatchEvent(new Event('schedule-summary'));
  };
  function queuePreview(expanded = false) {
    clearTimeout(timer);
    const current = ++generation;
    if (kind.value === 'event') return publish('');
    const inputs = [intervalHours, intervalMinutes, clockHour, clockMinute, expression, timeZone];
    if (inputs.some(input => !input.disabled && !input.validity.valid)) return publish('주기와 시각을 확인하세요.');
    const trigger = read();
    publish('예정 시각 계산 중…');
    timer = setTimeout(async () => {
      if (!form.isConnected || generation !== current) return;
      try {
        const result = await scheduleRequest('/preview', { method: 'POST', body: { trigger } });
        if (generation !== current || !form.isConnected) return;
        let slots = result.nextRunAts;
        const step = trigger.everyMinutes * 60000;
        if (step && trigger.everyMinutes === existing?.everyMinutes && existing.anchorAt) {
          const base = Date.parse(existing.anchorAt), now = Date.parse(result.now);
          if (Number.isFinite(base) && Number.isFinite(now))
            slots = slots.map((_, i) => base + (Math.max(1, Math.floor((now - base) / step) + 1) + i) * step);
        }
        const times = (Array.isArray(slots) ? slots : []).slice(0, 5).map(iso => scheduleDate(iso, trigger.timeZone));
        publish(times[0] || '예정된 실행 없음', times, times.length > 0);
      } catch (cause) {
        if (current === generation) publish(cause.message);
      }
    }, expanded ? 0 : 300);
  }
  preview.onclick=()=>queuePreview(true);
  sync();
  return { original: read(), read };
}
