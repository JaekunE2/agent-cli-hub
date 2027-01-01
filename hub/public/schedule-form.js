function scheduleReviewFields(item) {
  if (!item?.settingsReviewRequired) return '';
  const options = [
    {queue:'동시 실행 · 한 건 대기',replace:'동시 실행 · 기존 실행 교체'}[item.overlap],
    item.target?.fallbackAccountId && '대체 계정 · '+item.target.fallbackAccountId,
    item.verification && '자동 검증 · '+item.verification.path+' · '+item.verification.behavior,
    item.trigger?.event==='error' && '발생 조건 · Hub 서버 오류',
  ].filter(Boolean);
  return `<fieldset class="sch-review" data-sch-review><legend>이전 설정 확인</legend>
    <p>이 허브에서 지원하지 않는 설정입니다. 저장 전까지 원래 값이 유지됩니다.</p>
    <ul>${options.map(v=>`<li>${esc(v)}</li>`).join('')}</ul>
    <label><input type="checkbox" name="replaceUnsupported" required>
      위 설정을 제거하고 선택한 옵션으로 저장합니다.</label>
  </fieldset>`;
}

function openScheduleForm({ item, projects, capabilities, support = {}, defaults, apps = [], schedules, activateOnSave = false, onSaved = () => {}, onClose }) {
  const canVerify = support.automaticVerification !== false;
  const liveOnly = support.sessionTargets === 'live';
  const linked = !item && ['succeeded','failed'].includes(defaults?.trigger?.event);
  const scheduleFormId='schedule-'+Date.now();
  const blueprints = !item && !linked && Array.isArray(SCHEDULE_BLUEPRINTS) ? SCHEDULE_BLUEPRINTS : [];
  const activeEditHint = item && item.state === 'active'
    ? `<div class="schedule-notice sch-edit-active-hint" role="note" data-sch-active-hint>
        <span>${item.activationRequired ? '이전 예약입니다. 일시정지하고 설정을 저장한 뒤 재개하면 자동 실행됩니다.' : '편집한 내용을 저장하려면 먼저 일시정지하세요.'}</span>
        <button type="button" class="btn-sm" data-sch-pause-now>지금 일시정지</button>
      </div>` : '';
  const blueprintStrip = blueprints.length
    ? `<div class="sch-blueprints" role="group" aria-label="빠른 Cron 템플릿">
        <span class="sch-help">템플릿</span>
        ${blueprints.map(bp => `<button type="button" class="sch-blueprint-chip" data-sch-blueprint="${esc(bp.id)}" title="${esc(bp.cadence)} (${esc(bp.expression)})">${esc(bp.name)} <small>${esc(bp.expression)}</small></button>`).join('')}
      </div>` : '';
  const drawer = openDrawer({
    title: item ? '스케줄 편집' : linked ? '후속 단계 추가' : '스케줄 만들기',
    width: 640,
    focus: true,
    onClose,
    bodyHTML: `<form class="schedule-form" id="${scheduleFormId}" novalidate>
      ${activeEditHint}
      ${scheduleReviewFields(item)}
      ${linked ? '<strong data-sch-follow></strong>' : ''}
      ${blueprintStrip}
      <label>이름 <input name="name" required maxlength="120" placeholder="예: 일일 서버 점검" value="${esc(item?.name || defaults?.name || '')}"></label>
      ${scheduleTargetFields()}
      <label>작업 지시 <textarea name="prompt" required maxlength="16000" rows="3" placeholder="주기적으로 실행할 작업 지시를 입력하세요">${esc(item?.prompt ?? defaults?.prompt ?? '')}</textarea></label>
      ${linked ? `<details data-sch-link><summary>선행 조건 변경</summary>${scheduleTriggerFields()}</details>` : scheduleTriggerFields()}
      <details class="sch-advanced" ${item?.settingsReviewRequired ? 'open' : ''}>
        <summary>고급 옵션</summary>
        <div class="sch-adv-body">
          <label>참조 폴더 (한 줄에 하나) <textarea name="referenceDirs" rows="2"></textarea></label>
          <div class="sch-grid-3">
            <label>동시 실행 <select name="overlap" aria-describedby="${scheduleFormId}-policy">
              <option value="skip">겹친 실행 건너뛰기</option><option value="queue">한 건 대기</option><option value="replace">기존 실행 교체</option>
            </select></label>
            <label>놓친 실행 <select name="misfire">
              <option value="skip">지난 실행 건너뛰기</option><option value="run_once">최근 누락 한 번 실행</option>
            </select></label>
            <label>제한 시간 (초) <input name="timeoutSec" type="number" required min="30" max="3600" value="${item?.timeoutSec ?? 900}"></label>
          </div>
          <p class="sch-help" data-sch-policy id="${scheduleFormId}-policy"></p>
          <fieldset ${canVerify ? '' : 'disabled'}>
            <legend>실행 후 자동 검증 ${canVerify ? '(선택)' : '· 지원 안 함'}</legend>
            <p class="sch-help">${canVerify ? '실행이 성공하면 선택한 세션이나 앱의 작업 폴더에서 테스트를 실행합니다.' : '이 허브에서는 예약 실행 후 테스트를 자동으로 시작할 수 없습니다.'}</p>
            <div ${canVerify || item?.verification ? '' : 'hidden'}>
            <label>테스트 파일 <input name="verifyPath" maxlength="260" placeholder="tests/save.test.js" value="${esc(item?.verification?.path || '')}"></label>
            <label>기대 동작 <input name="verifyBehavior" maxlength="500" value="${esc(item?.verification?.behavior || '')}"></label></div>
          </fieldset>
        </div>
      </details>
    </form>`,
    footerHTML: `<div class="sch-recap"><div data-sch-summary></div><div role="alert" data-form-error></div></div>
      ${!item && activateOnSave ? `<label class="schedule-activate"><input type="checkbox" name="activate" form="${scheduleFormId}"> 자동 실행</label>` : ''}
      <button type="button" data-drw-close>취소</button><button type="button" class="primary" data-schedule-save>저장</button>`,
  });
  drawer.classList.add('sch-editor');
  const form = $('form', drawer);
  const fields = form.elements;
  for (const option of fields.overlap.options) {
    if (Array.isArray(support.overlapModes) && !support.overlapModes.includes(option.value)) {
      option.disabled = true;
      option.text += ' (지원 안 함)';
    }
  }
  fields.overlap.value = item?.overlap || 'skip';
  fields.misfire.value = item?.misfire || 'skip';
  const trigger = bindScheduleTrigger(form, item?.trigger ?? defaults?.trigger, schedules, item?.id, liveOnly);
  const target = bindScheduleTarget(fields, projects, capabilities, item?.target ?? defaults?.target, apps, liveOnly);
  const save = $('[data-schedule-save]', drawer);
  const error = $('[data-form-error]', drawer);
  save.onclick = () => form.requestSubmit();
  const initial = blueprints.find(bp => bp.name === defaults?.name && bp.expression === defaults.trigger?.expression);
  let lastBlueprintName = initial?.name, lastBlueprintPrompt = initial?.prompt;
  form.querySelectorAll('[data-sch-blueprint]').forEach(btn => {
    const selected = initial?.id === btn.dataset.schBlueprint;
    btn.setAttribute('aria-pressed', String(selected));
    btn.classList.toggle('on', selected);
    btn.onclick = () => {
      const bp = blueprints.find(x => x.id === btn.dataset.schBlueprint);
      if (!bp) return;
      if (!fields.name.value.trim() || fields.name.value === lastBlueprintName) {
        fields.name.value = bp.name;
        lastBlueprintName = bp.name;
      }
      fields.kind.value = 'cron';
      fields.expression.value = bp.expression;
      fields.kind.dispatchEvent(new Event('change', { bubbles: true }));
      if (!fields.prompt.disabled && (!fields.prompt.value.trim() || fields.prompt.value === lastBlueprintPrompt)) {
        fields.prompt.value = bp.prompt;
        lastBlueprintPrompt = bp.prompt;
      }
      form.querySelectorAll('[data-sch-blueprint]').forEach(el => {
        el.setAttribute('aria-pressed', el === btn ? 'true' : 'false');
        el.classList.toggle('on', el === btn);
      });
      form.dispatchEvent(new Event('schedule-summary'));
    };
  });
  const pauseNowBtn = $('[data-sch-pause-now]', form);
  if (pauseNowBtn && item) {
    save.disabled = true;
    pauseNowBtn.onclick = async () => {
      if (pauseNowBtn.disabled) return;
      pauseNowBtn.disabled = true;
      pauseNowBtn.textContent = '정지 중…';
      try {
        const res = await scheduleRequest(schedulePath(item.id) + '/pause', { method: 'POST', body: { revision: item.revision } });
        item.state = 'paused';
        const nextRev = res?.item?.revision ?? res?.schedule?.revision ?? (Number.isInteger(res?.revision) ? res.revision : null);
        if (nextRev !== null) item.revision = nextRev;
        else {
          const refreshed = await scheduleRequest().catch(() => null);
          const fresh = refreshed?.items?.find(x => x.id === item.id);
          if (fresh) item.revision = fresh.revision;
        }
        save.disabled = false;
        const hint = $('[data-sch-active-hint]', form);
        if (hint) {
          hint.classList.add('is-paused');
          hint.replaceChildren();
          const msg = document.createElement('span');
          msg.textContent = '✓ 일시정지되었습니다. 변경 내용을 확인하고 저장하세요.';
          hint.append(msg);
        }
        form.dispatchEvent(new Event('schedule-summary'));
        onSaved();
      } catch (cause) {
        error.textContent = cause.message;
        pauseNowBtn.disabled = false;
        pauseNowBtn.textContent = '지금 일시정지';
      }
    };
  }
  bindScheduleSummary(form,trigger,target,item);
  function report(field,message) {
    error.textContent=message;
    field?.setAttribute('aria-invalid','true');
    for (let p=field?.parentElement;p && p!==form;p=p.parentElement) if(p.tagName==='DETAILS') p.open=true;
    field?.focus({preventScroll:true});
    field?.scrollIntoView({block:'center'});
  }
  form.oninput=event=>{
    error.textContent='';
    event.target.removeAttribute('aria-invalid');
  };
  form.onsubmit = async event => {
    event.preventDefault();
    if (save.disabled) return;
    if (fields.replaceUnsupported && !fields.replaceUnsupported.checked)
      return report(fields.replaceUnsupported,'변경할 이전 설정을 확인하세요.');
    for (const el of form.elements) {
      if (!el.disabled && el.selectedOptions?.[0]?.disabled)
        return report(el,'현재 사용할 수 없는 항목입니다. 다른 옵션을 선택하세요.');
      if (!el.willValidate) continue;
      const blank = el.required && !el.value.trim();
      if (blank || !el.validity.valid) return report(el,blank ? '필수 항목을 입력하거나 선택하세요.' : el.validationMessage);
    }
    const body = {
      name: fields.name.value.trim(), trigger: trigger.read(), target: target(),
      prompt: fields.prompt.value, overlap: fields.overlap.value,
      misfire: fields.misfire.value, timeoutSec: fields.timeoutSec.valueAsNumber,
    };
    if (body.target.appId) delete body.prompt;
    if (body.trigger.event==='agent' && body.trigger.target===body.target.sessionId)
      return report(fields.eventSource,'실행 대상과 다른 세션을 선택하세요.');
    const path = fields.verifyPath.value.trim(), behavior = fields.verifyBehavior.value.trim();
    if (fields.replaceUnsupported?.checked) {
      body.replaceUnsupported = true;
      body.verification = null;
      delete body.target.fallbackAccountId;
    } else if (canVerify && (path || behavior)) {
      if (!path || !behavior) return report(path ? fields.verifyBehavior : fields.verifyPath,'자동 검증에는 테스트 파일과 기대 동작을 모두 입력하세요.');
      body.verification = { path, behavior };
    } else if (canVerify && item?.verification) body.verification = null;
    if (fields.activate?.checked) body.activate = true;
    if (item) {
      body.revision = item.revision;
      if (JSON.stringify(body.trigger) === JSON.stringify(trigger.original)) delete body.trigger;
    }
    save.disabled = true;
    error.textContent = '';
    try {
      await scheduleRequest(item ? schedulePath(item.id) : '', { method: item ? 'PATCH' : 'POST', body });
      drawer.close();
      if (item) toast('설정을 저장했습니다. 자동 실행하려면 예약을 재개하세요.');
      else toast(body.activate ? '활성 스케줄을 저장했습니다.' : '스케줄을 일시정지 상태로 저장했습니다.');
      onSaved();
    } catch (cause) {
      if(cause.folder) {
        const field=fields.referenceDirs;
        const lines=field.value.split('\n');
        let index=0;
        const line=lines.findIndex(text=>text.trim() && ++index===cause.folder);
        report(field,cause.message);
        if(line>=0) {
          const start=lines.slice(0,line).reduce((a,s)=>a+s.length+1,0);
          field.setSelectionRange(start,start+lines[line].length);
        }
        return;
      }
      error.textContent = cause.code === 'INVALID_TRIGGER' && ['succeeded','failed'].includes(fields.eventType.value) && fields.kind.value === 'event'
        ? '선행 스케줄과 순환 연결, 같은 작업의 중복 여부를 확인하세요.' : cause.message;
      if (cause.code === 'SCHEDULE_CONFLICT') onSaved();
    } finally {
      save.disabled = false;
    }
  };
  return drawer;
}

function bindScheduleSummary(form, trigger, target, item) {
  const f=form.elements, root=form.closest('.drw-panel');
  const info=$('[data-sch-summary]',root);
  const commit=$('[data-schedule-save]',root);
  const label=el=>el.value && el.selectedOptions?.[0]?.text;
  function describe() {
    const picked=target(), t=trigger.read();
    const app=!f.appId.disabled, proj=!f.projectId.disabled;
    const destination=app ? [label(f.appId),label(f.appActionId)]
      : [proj ? label(f.projectId) : '',picked.version,label(f.taskId),picked.sessionLabel,
         !proj && !picked.sessionLabel && base(picked.cwd || ''),label(f.cli),!f.localModel.disabled && label(f.localModel)];
    const what=destination.filter(Boolean).join(' · ') || '실행 대상 선택';
    const when=t.kind==='event' ? [t.event==='file'?t.target:!f.eventSource.disabled?label(f.eventSource):'',formatScheduleCadence(t)].filter(Boolean).join(' · ')
      : formatScheduleCadence(t);
    const follows=$('[data-sch-follow]',root);
    if(follows) follows.textContent=t.kind==='event'?`${when} → ${what}`:what;
    const missing=!f.name.value.trim() ? '이름 입력' : !app && !f.prompt.value.trim() ? '작업 지시 입력'
      : [...form.elements].some(el=>el.willValidate && !el.validity.valid) ? '입력 항목 확인' : '';
    const active=item ? scheduleIsActive(item) : f.activate?.checked;
    commit.textContent=item ? '변경 저장' : active ? '저장하고 켜기' : '정지 상태로 저장';
    const first=f.preview.dataset.first;
    info.textContent=[missing,`${when} → ${what}`,t.kind==='event' ? '' : `${active?'다음 실행 예상':'재개 시 예상'} · ${first}`].filter(Boolean).join('\n');
    info.title=info.textContent;
    $('[data-sch-policy]',form).textContent=[
      f.overlap.selectedOptions[0]?.disabled ? '이전 동시 실행 방식은 지원되지 않습니다. 겹친 실행 건너뛰기를 선택하세요.'
      : f.overlap.querySelector('option:disabled') ? '이 허브에서는 실행이 겹치면 새 요청을 건너뜁니다.'
      : {skip:'실행 중이면 새 요청을 건너뜁니다.',queue:'실행 중이면 한 건만 대기합니다.',replace:'진행 중인 작업을 중단 요청하고 종료 확인 후 교체합니다.'}[f.overlap.value],
      f.misfire.value==='skip'?'놓친 실행은 건너뜁니다.':'최근 놓친 실행을 한 번 처리합니다.',
    ].join(' ');
  }
  for(const type of ['change','input','click','schedule-summary'])form.addEventListener(type,describe);
  f.activate?.addEventListener('change',describe);
  describe();
}
