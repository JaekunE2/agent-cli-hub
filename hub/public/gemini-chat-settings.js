'use strict';

function mountGeminiSettings(toggle, settings, hasDraft, onSwitch, onError) {
  const account = $('[data-chat-acc]', settings);
  const apply = $('button', settings);
  const agents = [['claude', 'Claude Code'], ['codex', 'Codex'], ['agy', 'Antigravity']];
  const enabled = agents.filter(([kind]) => kind !== 'agy' || state.features?.agy !== false);
  const controller = createCliModelEffortController({
    modelPick: $('[data-chat-model-pick]', settings), allowCustomModel: false,
    effortSel: $('[data-chat-effort]', settings), getAccount: () => account.value,
  });
  let loaded = false;
  let loading = false;
  const sync = () => {
    const kind = account.selectedOptions[0]?.dataset.agent;
    if (kind) controller.setCli(kind);
    apply.disabled = !kind;
  };
  account.onchange = sync;
  apply.onclick = () => onSwitch({ account: account.value, ...controller.getValues() });
  toggle.onclick = async () => {
    settings.hidden = !settings.hidden;
    toggle.setAttribute('aria-expanded', String(!settings.hidden));
    if (settings.hidden || loaded || loading) return;
    loading = true;
    try {
      const result = await api('/api/switch/candidates', { requireOk: true });
      account.replaceChildren(new Option('CLI 선택', ''), ...enabled.map(([kind, label]) => {
        const group = document.createElement('optgroup');
        group.label = label;
        const candidates = (result.candidates || []).filter(item => item.agent === kind);
        const options = candidates.length ? candidates : [{ id: '__cli__:' + kind, label: label + ' (기본 로그인)', usable: true }];
        for (const item of options) {
          const option = new Option(item.label, item.id);
          option.dataset.agent = kind;
          option.disabled = !item.usable;
          group.append(option);
        }
        return group;
      }));
      account.disabled = false;
      loaded = true;
      sync();
    } catch (error) {
      onError(error.message);
    } finally {
      loading = false;
    }
  };
  settings.onkeydown = event => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      settings.hidden = true;
      toggle.setAttribute('aria-expanded', 'false');
      toggle.focus();
    }
  };
  return () => {
    const label = hasDraft() ? 'CLI로 전환하고 전송' : 'CLI로 이어가기';
    if (apply.textContent !== label) apply.textContent = label;
  };
}
