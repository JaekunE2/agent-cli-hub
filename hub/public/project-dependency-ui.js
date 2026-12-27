'use strict';

function projectQueueCounts(p) {
  const all = p.scope?.allTasks || p.tasks;
  const byId = new Map(all.map(t => [t.id, t]));
  const pendingParents = new Set(all.filter(t => !t.autoExclude && t.stage !== 'done').map(t => t.parentId));
  let ready = 0, blocked = 0, nextTask = null;
  for (const task of p.tasks) {
    if (task.stage !== 'planned' || task.reviewPaused || task.launchBlock || task.autoExclude) continue;
    const parent = byId.get(task.parentId);
    if (task.parentId && (!parent || parent.autoExclude || parent.reviewPaused || parent.launchBlock || parent.stage === 'done')) continue;
    if ((task.prerequisites || task.after || []).some(id => byId.get(id)?.stage !== 'done')) blocked++;
    else if (!pendingParents.has(task.id)) { ready++; nextTask ||= task; }
  }
  return { ready, blocked, nextTask };
}

// Only an explicit user choice narrows an existing whole-card prerequisite.
function bindProjectDependencies(dialog, p, task) {
  const choices = dialog.querySelector('.pj-choices');
  if (!choices || (task && task.stage !== 'planned')) return;
  const inputs = new Map([...choices.querySelectorAll('[name=after]')].map(input => [input.value, input]));
  const children = new Map();
  for (const row of p.tasks) {
    if (!row.parentId || !inputs.has(row.parentId) || !inputs.has(row.id)) continue;
    if (!children.has(row.parentId)) children.set(row.parentId, []);
    children.get(row.parentId).push(row);
  }
  if (!children.size) return;
  const hint = document.createElement('small');
  hint.className = 'ums';
  hint.textContent = '선택한 하위 작업이 완료되면 다른 하위 작업을 기다리지 않고 시작할 수 있습니다. 전체 결과가 필요하면 상위 작업을 선택하세요.';
  const controls = document.createElement('div');
  choices.before(hint, controls);
  const update = () => {
    controls.replaceChildren();
    for (const [pid, subs] of children) {
      const parent = inputs.get(pid);
      if (!parent.checked) continue;
      const title = p.tasks.find(t => t.id === pid).title;
      const label = document.createElement('label');
      label.textContent = '선행 조건 · ' + title;
      const picker = document.createElement('select');
      picker.dataset.depSource = pid;
      picker.add(new Option('전체 완료 후 시작', ''));
      for (const sub of subs) picker.add(new Option('↳ ' + sub.title, sub.id));
      picker.onchange = () => {
        const chosen = inputs.get(picker.value);
        if (!chosen) return;
        parent.checked = false;
        chosen.checked = true;
        chosen.dispatchEvent(new Event('change', { bubbles: true }));
        chosen.focus();
      };
      label.append(picker);
      controls.append(label);
    }
  };
  choices.addEventListener('change', update);
  update();
}
