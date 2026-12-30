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
  const rows = slots.map(([key, label, fallback]) => {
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
    const sync = () => { row.querySelector('[data-options]').hidden = !agent.value; };
    agent.addEventListener('change', sync);
    sync();
    bindProjectAccounts(row, selected?.account || '', { agent: 'custom' }, selected?.model, selected?.effort,
      { ignoreAgent: id => !id || projectApiMode(id), initServiceTier: selected?.serviceTier || '' });
    bindProjectApiFields(row, agent, row.querySelector('[data-review-cli]'), selected);
    return row;
  });
  host.addEventListener('invalid', () => { host.open = true; }, true);
  const leader = host.querySelector('[name=leaderCards]');
  leader.checked = !!defaults.leaderCards;
  const summary = host.querySelector('summary');
  const update = () => {
    const values = rows.map(row => row.querySelector('[name=agent]').value);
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
    const value = name => row.querySelector('[name=' + name + ']').value;
    const agent = value('agent');
    if (agent) {
      if (projectApiMode(agent)) {
        execution[row.dataset.target] = projectApiFormValue({ get: value }, agent);
      } else {
        const fastChk = row.querySelector('[name=fastMode]');
        const model = (row.querySelector('[name=modelPick]')?.value || value('model') || '').trim();
        const entry = { agent, account: value('account'), model, effort: value('effort') };
        if (agent === 'codex' && fastChk && !fastChk.disabled && fastChk.checked) entry.serviceTier = 'fast';
        execution[row.dataset.target] = entry;
      }
    }
  }
  if (dialog.querySelector('[name=leaderCards]')?.checked) execution.leaderCards = true;
  return execution;
}
