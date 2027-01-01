'use strict';

function bindProjectExecution(dialog, project) {
  const host = dialog.querySelector('[data-project-execution]');
  if (!host) return;
  const defaults = project?.execution || {};
  const slots = [
    ['plan', '자동 설계', '프로젝트 기본 CLI'],
    ['card', '새 카드', '프로젝트 기본 CLI'],
    ['merge', '충돌 해결', '병합 역할 또는 프로젝트 기본 CLI'],
  ];
  const agents = slots.map(([key, label, fallback]) => {
    const row = document.createElement('div');
    row.className = 'pj-review-target-fields';
    row.dataset.target = key;
    row.innerHTML = projectAgentField(label, '', undefined, true) +
      '<div data-options><div data-review-cli>' + projectAccountField + projectModelEffortFields +
      '</div>' + projectApiFields + '</div>';
    host.append(row);
    const agent = row.querySelector('[name=agent]');
    agent.prepend(new Option(fallback, ''));
    const selected = defaults[key];
    agent.value = selected?.agent || '';
    // Preserve unavailable presets until their own row is edited.
    row._preset = selected;
    for (const event of ['input', 'change']) row.addEventListener(event, () => { row._preset = null; }, true);
    const sync = () => { row.querySelector('[data-options]').hidden = !agent.value; };
    agent.addEventListener('change', sync);
    sync();
    bindProjectAccounts(row, selected?.account || '', { agent: 'custom' }, selected?.model, selected?.effort,
      { ignoreAgent: id => !id || projectApiMode(id), initServiceTier: selected?.serviceTier || '' });
    bindProjectApiFields(row, agent, row.querySelector('[data-review-cli]'), selected, () => !!row._preset);
    return agent;
  });
  host.addEventListener('invalid', () => { host.open = true; }, true);
  host.querySelector('[name=leaderCards]').checked = !!defaults.leaderCards;
  const summary = host.querySelector('summary');
  const update = () => {
    const values = agents.map(agent => agent.value);
    summary.textContent = values.some(Boolean)
      ? slots.map(([, label], i) => label + ' ' + (values[i] ? projectApiName(values[i]) : '기본')).join(' · ')
      : '설계·새 카드·충돌 해결 실행기 지정';
  };
  host.addEventListener('change', update);
  update();
}

function readProjectExecution(dialog) {
  const execution = {};
  for (const row of dialog.querySelectorAll('[data-project-execution] [data-target]')) {
    const get = name => row.querySelector('[name=' + name + ']')?.value || '';
    const agent = get('agent'), key = row.dataset.target;
    if (row._preset) execution[key] = row._preset;
    else if (projectApiMode(agent)) execution[key] = projectApiFormValue({ get }, agent);
    else if (agent) execution[key] = {
      agent, account: get('account'), model: (get('modelPick') || get('model')).trim(),
      effort: get('effort'), serviceTier: projectServiceTier(row, agent),
    };
  }
  if (dialog.querySelector('[name=leaderCards]')?.checked) execution.leaderCards = true;
  return execution;
}
