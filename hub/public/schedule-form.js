function openScheduleForm({ item, projects, capabilities, defaults, apps = [], schedules = [], activateOnSave = false, onSaved = () => {}, onClose }) {
  const drawer = openDrawer({
    title: item ? '스케줄 편집' : '스케줄 만들기',
    width: 640,
    focus: true,
    onClose,
    bodyHTML: `<form class="schedule-form">
      <label>이름 <input name="name" required maxlength="120" placeholder="예: 일일 서버 점검" value="${esc(item?.name || defaults?.name || '')}"></label>
      ${scheduleTargetFields()}
      ${scheduleTriggerFields()}
      <label>프롬프트 <textarea name="prompt" required maxlength="16000" rows="4" placeholder="주기적으로 실행할 작업 지시를 입력하세요">${esc(item?.prompt ?? defaults?.prompt ?? '')}</textarea></label>
      <details class="sch-advanced">
        <summary>고급 옵션</summary>
        <div class="sch-adv-body">
          <label>참조 폴더 (한 줄에 하나) <textarea name="referenceDirs" rows="2"></textarea></label>
          <div class="sch-grid-3">
            <label>동시 실행 <select name="overlap">
              <option value="skip">건너뛰기</option><option value="queue">한 건 대기</option><option value="replace">기존 실행 교체</option>
            </select></label>
            <label>놓친 실행 (Misfire) <select name="misfire">
              <option value="skip">건너뛰기</option><option value="run_once">최근 누락 한 번 실행</option>
            </select></label>
            <label>제한 시간 (초) <input name="timeoutSec" type="number" required min="30" max="3600" value="${item?.timeoutSec ?? 900}"></label>
          </div>
          <p class="sch-help">이전 작업이 끝나지 않았거나 PC 절전 등으로 예약 시각을 놓쳤을 때의 동작을 정합니다.</p>
          <fieldset>
            <legend>세션 실행 후 자동 검증</legend>
            <label>테스트 파일 <input name="verifyPath" maxlength="260" placeholder="tests/save.test.js" value="${esc(item?.verification?.path || '')}"></label>
            <label>기대 동작 <input name="verifyBehavior" maxlength="500" value="${esc(item?.verification?.behavior || '')}"></label>
          </fieldset>
        </div>
      </details>
      ${!item && activateOnSave ? '<label class="schedule-activate"><input type="checkbox" name="activate"> 저장 후 다음 예약부터 실행</label>' : ''}
      <p role="status" data-form-error></p>
    </form>`,
    footerHTML: '<button type="button" data-drw-close>취소</button><button type="button" class="primary" data-schedule-save>저장</button>',
  });
  const form = $('form', drawer);
  const fields = form.elements;
  fields.overlap.value = item?.overlap || 'skip';
  fields.misfire.value = item?.misfire || 'skip';
  const trigger = bindScheduleTrigger(form, item?.trigger ?? defaults?.trigger, schedules);
  const target = bindScheduleTarget(fields, projects, capabilities, item?.target ?? defaults?.target, apps);
  const save = $('[data-schedule-save]', drawer);
  const error = $('[data-form-error]', drawer);
  save.onclick = () => form.requestSubmit();
  form.onsubmit = async event => {
    event.preventDefault();
    if (save.disabled) return;
    const body = {
      name: fields.name.value.trim(), trigger: trigger.read(), target: target(),
      prompt: fields.prompt.value, overlap: fields.overlap.value,
      misfire: fields.misfire.value, timeoutSec: fields.timeoutSec.valueAsNumber,
    };
    if (body.target.appId) delete body.prompt;
    const path = fields.verifyPath.value.trim(), behavior = fields.verifyBehavior.value.trim();
    if (!body.target.appId && (path || behavior)) {
      if (!path || !behavior) { error.textContent = '자동 검증에는 테스트 파일과 기대 동작을 모두 입력하세요.'; return; }
      body.verification = { path, behavior };
    } else if (item?.verification) body.verification = null;
    if (fields.activate?.checked) body.activate = true;
    if (!body.name || (!body.target.appId && !body.prompt.trim())) {
      error.textContent = '이름과 프롬프트를 입력하세요.';
      return;
    }
    if (item) {
      body.revision = item.revision;
      if (JSON.stringify(body.trigger) === JSON.stringify(trigger.original)) delete body.trigger;
    }
    save.disabled = true;
    error.textContent = '';
    try {
      await scheduleRequest(item ? schedulePath(item.id) : '', { method: item ? 'PATCH' : 'POST', body });
      drawer.close();
      if (!item) toast(body.activate ? '활성 스케줄을 저장했습니다.' : '스케줄을 일시정지 상태로 저장했습니다.');
      onSaved();
    } catch (cause) {
      error.textContent = cause.message;
      if (cause.code === 'SCHEDULE_CONFLICT') onSaved();
    } finally {
      save.disabled = false;
    }
  };
  return drawer;
}
