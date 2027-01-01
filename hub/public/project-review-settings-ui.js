const reviewCliNames = { agy:'AGY', claude:'Claude', codex:'Codex' };
function paintProjectReviewButton(button, review) {
  const target = review?.source === 'custom' && review.target;
  const name = target ? reviewCliNames[target.agent] || projectApiName(target.agent) : review?.source === 'role' ? '교차 리뷰 역할' : '카드 기본값';
  button.textContent = '검토 · ' + name + (review?.fallbacks?.length ? ' · 대체 ' + review.fallbacks.length : '');
  button.title = ['프로젝트 검토 설정',name,target?.model,review?.autoFallback && '자동 대체'].filter(Boolean).join(' · ');
}

function projectReviewSettingsForm(project) {
  const stored = project.reviewSettings || { source: 'task', autoFallback: false, fallbacks: [] };
  const dialog = projectDialog('프로젝트 검토 설정', `
    <label>기본 검토<select name="reviewSource">
      <option value="task">카드의 CLI·계정·모델 사용</option>
      <option value="custom">검토 실행 방식 지정</option>
      <option value="role">공통 교차 리뷰 역할 사용</option>
    </select></label>
    <div class="row pj-review-quick" role="group" aria-label="검토 AI 빠른 선택">
      ${Object.keys(reviewCliNames).map(agent=>`<button type="button" class="ghost btn-sm" data-review-quick="${agent}" aria-pressed="false" title="${esc(projectApiName(agent))}">${reviewCliNames[agent]}</button>`).join('')}
    </div>
    <small class="ums">카드 담당은 유지하고 검토할 AI만 변경합니다.</small>
    <div data-review-primary></div>
    <p class="ums" data-review-route role="status"></p>
    <div data-review-fallbacks></div>
    <button type="button" class="btn-sm" data-review-add>대체 검토 추가</button>
    <label class="row"><input type="checkbox" name="reviewFallback">같은 계정에서 여유 모델 자동 시도</label>
    <small class="ums">자동 시도 시 남은 사용량이 5% 이하면 여유 모델을 먼저 사용합니다. CLI마다 첫 계정을 유지하며 다른 계정은 건너뜁니다.</small>`, async () => {
    const read = row => {
      const value = name => row.querySelector(`[name="${name}"]`)?.value || '';
      const agent = value('agent');
      if (projectApiMode(agent)) return { agent, model: value('apiModel'), effort: value('apiEffort'),
        ...(agent === 'local' ? { serverId: value('apiServer') } : {}) };
      return { agent, account: value('account') === 'inherit' ? project.account || '' : value('account'),
        model: value('model').trim(), effort: value('effort'), serviceTier: projectServiceTier(row,agent) };
    };
    const reviewSettings = { source: source.value, autoFallback: auto.checked,
      ...(source.value === 'custom' ? { target: read(primary.firstElementChild) } : {}),
      fallbacks: [...fallbacks.children].map(read) };
    const accounts = new Map();
    for (const entry of [reviewSettings.target, ...reviewSettings.fallbacks]) {
      if (!entry || projectApiMode(entry.agent)) continue;
      const key = ['default', '__cli__:' + entry.agent].includes(entry.account) ? '' : entry.account;
      if (accounts.has(entry.agent) && accounts.get(entry.agent) !== key)
        throw new Error('같은 CLI에서는 검토 계정을 하나만 지정하세요.');
      accounts.set(entry.agent, key);
    }
    const latest = (await api(projectBoardUrl(project.id), { requireOk: true })).projects.find(p => p.id === project.id && !p.summaryOnly);
    if (!latest) throw new Error('프로젝트를 찾을 수 없습니다.');
    if (JSON.stringify(latest.reviewSettings) !== JSON.stringify(project.reviewSettings))
      throw new Error('다른 곳에서 검토 설정을 변경했습니다. 창을 다시 열어 최신 설정을 확인하세요.');
    await api('/api/projects', { method: 'POST', requireOk: true, body: { ...latest, reviewSettings } });
    await refreshProjects();
    const button = document.querySelector('[data-leader-review]');
    if (button?.dataset.leaderReview === project.id) paintProjectReviewButton(button, reviewSettings);
    toast('프로젝트 검토 설정을 저장했습니다.');
  });
  const source = dialog.querySelector('[name=reviewSource]');
  const auto = dialog.querySelector('[name=reviewFallback]');
  const primary = dialog.querySelector('[data-review-primary]');
  const fallbacks = dialog.querySelector('[data-review-fallbacks]');
  const add = dialog.querySelector('[data-review-add]');
  const route = dialog.querySelector('[data-review-route]');
  const quick = dialog.querySelectorAll('[data-review-quick]');
  const preview = () => {
    const selected = source.value === 'custom' && primary.querySelector('[name=agent]')?.value;
    for (const button of quick) button.setAttribute('aria-pressed', String(selected === button.dataset.reviewQuick));
    const base = source.value === 'custom' ? primary.querySelector('[data-review-summary]')?.textContent : source.selectedOptions[0]?.textContent;
    const next = [...fallbacks.querySelectorAll('[data-review-summary]')].map(el => el.textContent);
    if (auto.checked) next.push('같은 계정의 여유 모델');
    route.textContent = next.length
      ? `${base} → 모델 없음·인증·한도 오류 시 ${next.join(' → ')} · 중복 제외`
      : `${base} · 대체 검토 없이 종료`;
  };
  const renumber = () => {
    add.disabled = fallbacks.children.length >= 20;
    [...fallbacks.children].forEach((row, i) => {
      row.querySelector('legend').textContent = `${i + 2}번째 검토`;
      row.querySelector('[data-review-order]').textContent = `${i + 2}번째 검토`;
      row.querySelector('[data-review-up]').disabled = i === 0;
      row.querySelector('[data-review-down]').disabled = i === fallbacks.children.length - 1;
    });
    preview();
  };
  const editor = (host, settings, label, removable, open = false) => {
    const row = document.createElement('fieldset');
    row.className = 'pj-review-target';
    row.innerHTML = `<legend class="sr-only">${esc(label)}</legend>
      <details${open ? ' open' : ''}><summary><span data-review-order>${esc(label)}</span><small class="ums" data-review-summary></small></summary>
      <div class="pj-review-target-fields">
      <label>검토 실행 방식<select name="agent">${['codex', 'claude', 'agy', 'claude-api', 'local'].map(agent =>
        `<option value="${agent}"${agent === settings.agent ? ' selected' : ''}>${esc(projectApiName(agent))}</option>`).join('')}</select></label>
      <div data-review-cli>${projectAccountField}${projectModelEffortFields}</div>${projectApiFields}
      ${removable ? '<div class="row"><button type="button" data-review-up>위로</button><button type="button" data-review-down>아래로</button><button type="button" data-review-remove>제거</button></div>' : ''}
      </div></details>`;
    host.append(row);
    const agent = row.querySelector('[name=agent]');
    const cli = row.querySelector('[data-review-cli]');
    for (const [name, label] of [['account', '계정'], ['apiModel', '모델'], ['apiEffort', '추론 성능']]) {
      row.querySelector(`[name="${name}"]`).closest('label').firstChild.textContent = label;
    }
    const summary = row.querySelector('[data-review-summary]');
    const summarize = () => {
      const selected = name => row.querySelector(`[name="${name}"]`)?.selectedOptions?.[0]?.textContent || '';
      const apiMode = projectApiMode(agent.value);
      const model = row.querySelector(`[name="${apiMode ? 'apiModel' : 'model'}"]`)?.value || '기본 모델';
      const account = agent.value === 'local' ? selected('apiServer') : agent.value === 'claude-api' ? 'Hub API 키' : selected('account');
      summary.textContent = [projectApiName(agent.value), account, model, selected(apiMode ? 'apiEffort' : 'effort')].filter(Boolean).join(' · ');
      summary.title = summary.textContent;
      preview();
    };
    row.addEventListener('change', summarize);
    row.addEventListener('input', summarize);
    new MutationObserver(summarize).observe(row.querySelector('.pj-review-target-fields'), { childList: true, subtree: true });
    row.addEventListener('invalid', () => { row.querySelector('details').open = true; }, true);
    bindProjectAccounts(row, settings.account || '', project, settings.model, settings.effort,
      { ignoreAgent: projectApiMode, initServiceTier: settings.serviceTier });
    bindProjectApiFields(row, agent, cli, settings);
    summarize();
    if (removable) {
      row.querySelector('[data-review-remove]').onclick = () => {
        const focus = (row.nextElementSibling || row.previousElementSibling)?.querySelector('summary') || add;
        row.remove();
        renumber();
        focus.focus();
      };
      row.querySelector('[data-review-up]').onclick = () => { if (row.previousElementSibling) host.insertBefore(row, row.previousElementSibling); renumber(); row.querySelector('summary').focus(); };
      row.querySelector('[data-review-down]').onclick = () => { if (row.nextElementSibling) host.insertBefore(row.nextElementSibling, row); renumber(); row.querySelector('summary').focus(); };
      renumber();
    }
  };
  source.value = stored.source;
  auto.checked = stored.autoFallback;
  editor(primary, stored.target || { agent: project.agent || 'codex', account: project.account, model: project.model, effort: project.effort }, '기본 검토 실행', false);
  for (const target of stored.fallbacks) editor(fallbacks, target, '대체 검토', true);
  auto.onchange = preview;
  add.onclick = () => {
    editor(fallbacks, { agent: 'local' }, '대체 검토', true, true);
    fallbacks.lastElementChild.querySelector('[name=agent]').focus();
  };
  const sync = () => { primary.hidden = source.value !== 'custom'; primary.firstElementChild.disabled = primary.hidden; preview(); };
  for (const button of quick) button.onclick = () => {
    source.value = 'custom';
    const agent = primary.querySelector('[name=agent]');
    if (agent.value !== button.dataset.reviewQuick) {
      agent.value = button.dataset.reviewQuick;
      agent.dispatchEvent(new Event('change', { bubbles:true }));
    }
    primary.querySelector('details').open = true;
    sync();
  };
  source.onchange = sync;
  sync();
}
