// Project Role Presets (plan / dev / test / review / ops) & Per-CLI Agent Adapters UI
async function openProjectHarnessDrawer() {
  let stats = {};
  try {
    const res = await api('/api/projects/harness');
    if (res.error || !res.ok || !res.harness) throw new Error(res.error || 'Role · 에이전트 하네스를 불러오지 못했습니다.');
    state.projectHarness = res.harness;
    stats = res.stats || {};
  } catch (e) {
    if (!state.projectHarness?.roles) { toast(e.message, 5000, 'danger'); return; }
  }
  const harness = state.projectHarness || { roles: {}, adapters: {} };
  const roles = structuredClone(harness.roles || {});
  const adapters = structuredClone(harness.adapters || {});
  const roleOrder = ['plan', 'dev', 'test', 'review', 'merge', 'ops'];
  const adapterOrder = ['codex', 'claude', 'agy'];
  const effortOpts = [
    ['', 'CLI 기본값'],
    ['minimal', '최소 (minimal)'],
    ['low', '낮음 (low)'],
    ['medium', '보통 (medium)'],
    ['high', '높음 (high)'],
    ['xhigh', '매우 높음 (xhigh)'],
    ['ultra', 'ultra'],
    ['max', '최대 (max)'],
  ];
  const cliOpts = [
    ['', 'Project 기본값 따르기'],
    ['codex', 'Codex CLI'],
    ['claude', 'Claude Code'],
    ['agy', 'Antigravity (AGY)'],
    ['cursor', 'Cursor Agent'],
  ].filter(([k]) => k !== 'agy' || state.features?.agy !== false || Object.values(roles).some(r => r.agent === k));

  let activeTab = 'roles';
  let activeRole = 'plan';

  const bodyHTML = `
    <div class="ums" style="margin:0"><b>모든 프로젝트에 적용</b> · 작업을 시작하거나 서브 개발 채팅을 열 때 역할 지침에 해당 CLI의 규칙을 더합니다.</div>
    <div class="pj-hr-tabs" role="group" aria-label="Role · 에이전트 하네스 설정">
      <button type="button" class="on" data-hr-tab="roles">Role 프리셋 (6)</button>
      <button type="button" data-hr-tab="adapters">CLI 어댑터 (3)</button>
    </div>
    <div id="hrBody"></div>`;

  const footHTML = `
    <p class="pj-hr-save-error" role="alert" id="hrSaveError"></p>
    <button type="button" class="ghost danger" id="hrResetBtn">전체 복원</button>
    <span class="sp"></span>
    <button type="button" data-drw-close>취소</button>
    <button type="button" class="primary" id="hrSaveBtn">저장</button>`;

  const d = openDrawer({ title: 'Role · 에이전트 하네스 설정', bodyHTML, footerHTML: footHTML, width: 640 });
  const bodyEl = d.querySelector('#hrBody');

  const changes = { roles: {}, adapters: {} };
  const update = () => {
    for (const section of bodyEl.querySelectorAll('[data-hr-role], [data-hr-adapter]')) {
      const id = section.dataset.hrRole || section.dataset.hrAdapter;
      const key = section.dataset.hrRole ? 'roles' : 'adapters';
      const target = section.dataset.hrRole ? roles : adapters;
      const initial = harness[key]?.[id] || { id };
      const next = { ...initial };
      let changed = false;
      for (const field of section.querySelectorAll('[data-hr-field]')) {
        const name = field.dataset.hrField;
        const check = field.type === 'checkbox';
        next[name] = check ? field.checked : field.value.trim();
        if (next[name] !== (check ? !!initial[name] : String(initial[name] || '').trim())) changed = true;
        if (name === 'model') field.setCustomValidity(/^[\w.\-:/\[\]]{0,120}$/.test(next.model) ? '' : '모델 ID를 확인하세요.');
      }
      target[id] = next;
      if (changed) changes[key][id] = next;
      else delete changes[key][id];
      const indicator = section.querySelector('[data-hr-state]');
      indicator.textContent = changed ? '수정됨' : key === 'roles' ? '공통' : next.rules ? '공통 + 추가 규칙' : '공통만';
      indicator.classList.toggle('on', changed);
    }
    const count = Object.keys(changes.roles).length + Object.keys(changes.adapters).length;
    saveBtn.textContent = count ? `수정한 ${count}개 저장` : '저장';
    saveBtn.disabled = !count;
  };
  const valid = () => [...bodyEl.querySelectorAll('[data-hr-field]')].every(field => field.reportValidity());
  bodyEl.addEventListener('input', update);

  const render = () => {
    for (const b of d.querySelectorAll('[data-hr-tab]')) {
      const selected = b.dataset.hrTab === activeTab;
      b.classList.toggle('on', selected);
      b.setAttribute('aria-pressed', String(selected));
    }
    if (activeTab === 'roles') {
      const options = roleOrder.map(id => `<option value="${id}"${activeRole === id ? ' selected' : ''}>${esc(roles[id]?.label || id)} · ${id}${changes.roles[id] ? ' *' : ''}</option>`).join('');
      const r = roles[activeRole] || { id: activeRole, label: activeRole, agent: '', account: '', model: '', effort: '', readOnly: false, writableGlobs: '', template: '' };
      const rs = stats[activeRole];
      const statBadge = rs?.done ? `<span class="badge">완료 ${rs.done} · 1차 통과 ${Math.round((rs.firstPass / rs.done) * 100)}%</span>` : '';
      const editorHTML = `<section class="pj-hr-card" data-hr-role="${esc(activeRole)}">
        <div class="row" style="justify-content:space-between">
          <label class="pj-hr-field">편집할 역할<select data-hr-pick-role>${options}</select></label>
          <span class="badge" data-hr-state></span>
          ${statBadge}
        </div>
        <div class="pj-me-grid">
          <label class="pj-hr-field">기본 추천 CLI<select data-hr-field="agent">${cliOpts.map(([v, l]) => `<option value="${esc(v)}" ${r.agent === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
          <label class="pj-hr-field">추천 추론 성능<select data-hr-field="effort">${effortOpts.map(([v, l]) => `<option value="${esc(v)}" ${r.effort === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
        </div>
        <div class="pj-me-grid">
          <label class="pj-hr-field">추천 모델 ID<input data-hr-field="model" maxlength="120" value="${esc(r.model || '')}" placeholder="예: opus, gpt-5.4, gemini-4-argon-high"></label>
          <label class="pj-hr-field">기본 계정 ID (선택)<input data-hr-field="account" maxlength="160" value="${esc(r.account || '')}" placeholder="비워두면 현재/Project 계정"></label>
        </div>
        <div class="pj-me-grid" style="align-items:center">
          <label class="row" style="gap:6px;cursor:pointer"><input type="checkbox" data-hr-field="readOnly"${r.readOnly ? ' checked' : ''}><span>읽기 전용 Role (코드 수정 제한)</span></label>
          <label class="pj-hr-field">쓰기 허용 경로 (쉼표 구분, 선택)<input data-hr-field="writableGlobs" maxlength="500" value="${esc(r.writableGlobs || '')}" placeholder="예: docs/**, *.md"></label>
        </div>
        <label class="pj-hr-field">행동 제약 · 완료 기준 템플릿<textarea data-hr-field="template" maxlength="3000" rows="6">${esc(r.template || '')}</textarea></label>
      </section>`;

      bodyEl.innerHTML = `<div style="display:flex;flex-direction:column;gap:12px">
        ${editorHTML}
      </div>`;
    } else {
      bodyEl.innerHTML = `<div style="display:flex;flex-direction:column;gap:12px">${adapterOrder.map((cli) => {
        const a = adapters[cli] || { id: cli, label: cli, rules: '' };
        return `<section class="pj-hr-card" data-hr-adapter="${esc(cli)}">
          <div class="row" style="justify-content:space-between">
            <span class="row" style="gap:6px">${typeof agentIcon === 'function' ? agentIcon(cli) : ''}<b>${esc(a.label || cli)}</b></span>
            <span class="badge" data-hr-state></span>
          </div>
          <label class="pj-hr-field">CLI 전용 추가 운영 규칙<textarea data-hr-field="rules" maxlength="2000" rows="4" style="min-height:90px">${esc(a.rules || '')}</textarea></label>
        </section>`;
      }).join('')}</div>`;
    }
    update();
  };
  function selectedRole(e) {
    update();
    if (!e.target.matches('[data-hr-pick-role]')) return;
    if (!valid()) { e.target.value = activeRole; return; }
    activeRole = e.target.value;
    render();
    bodyEl.querySelector('[data-hr-pick-role]').focus();
  }
  bodyEl.addEventListener('change', selectedRole);
  d.addEventListener('click', e => {
    const tab = e.target.closest('[data-hr-tab]')?.dataset.hrTab;
    if (!tab || tab === activeTab) return;
    update();
    if (!valid()) return;
    activeTab = tab;
    render();
  });

  const saveBtn = d.querySelector('#hrSaveBtn');
  const resetBtn = d.querySelector('#hrResetBtn');
  const errorEl = d.querySelector('#hrSaveError');
  const formBody = d.querySelector('.drw-body');
  const persist = async (body, button, message) => {
    if (button.disabled || formBody.inert) return;
    saveBtn.disabled = resetBtn.disabled = formBody.inert = true;
    errorEl.textContent = '';
    try {
      const r = await api('/api/projects/harness', { method: 'POST', body, requireOk: true });
      if (!r?.harness || r.error) throw new Error(r?.error || '하네스 설정 저장 응답이 올바르지 않습니다.');
      state.projectHarness = r.harness;
      d.close();
      toast(message);
      if (typeof viewProjects === 'function' && state.sel?.kind === 'projects') viewProjects();
    } catch (e) {
      errorEl.textContent = e.message;
    } finally {
      resetBtn.disabled = formBody.inert = false;
      if (d.isConnected) update();
      if (errorEl.textContent && document.activeElement === document.body) button.focus();
    }
  };

  resetBtn.onclick = async () => {
    if (!await confirmHubMessage('모든 프로젝트의 역할 6개와 CLI 규칙 3개를 기본값으로 되돌릴까요? 저장하지 않은 수정도 사라집니다.')) return;
    return persist({ action: 'reset' }, resetBtn, 'Role · 에이전트 하네스를 기본값으로 복원했습니다.');
  };

  saveBtn.onclick = () => {
    update();
    if (!valid()) return;
    return persist({ ...changes }, saveBtn, 'Role · 에이전트 하네스를 저장했습니다.');
  };

  render();
}
window.openProjectHarnessDrawer = openProjectHarnessDrawer;
