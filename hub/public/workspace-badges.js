const folderStateLabel = (value) => ({ trusted: '신뢰됨', untrusted: '미신뢰', unknown: '신뢰 확인 불가' })[value] || '신뢰 확인 불가';
const folderEndpoint = (key) => `/api/sessions/${encodeURIComponent(key)}/folders`;
const localFolderUI = () => !window.HUB_RELAY && !window.HUB_RELAY_BASE && !window.QUICK_TUNNEL
  && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

function folderTarget(item, term = false, readOnly = false) {
  if (!item) return;
  const context = item.folderContext;
  return { key: context?.sessionKey || (term ? `term:${item.id}`
    : item.sessionId ? `session:${item.agent || 'claude'}:${item.sessionId}` : ''), readOnly,
  primaryCwd: localFolderUI() ? (Object.hasOwn(context || {}, 'primaryCwd') ? context.primaryCwd : item.cwd) : null,
  count: context?.referenceCount, trust: context?.trustState };
}

function folderBadgeContent({ primaryCwd, count, trust, suffix }) {
  const refBadge = count > 0 ? `<span class="badge c">+${count}</span>` : '';
  const warnBadge = trust === 'untrusted' ? '<span class="badge warn" title="미신뢰 폴더">!</span>' : '';
  return `${ICO.folder || ''}<span class="folder-short">${esc(primaryCwd ? suffix || base(primaryCwd) : '참조 폴더')}</span>${refBadge}${warnBadge}`;
}

const folderBadgeTitle = (target) => ['참조 폴더 설정', target.primaryCwd, target.count > 0 ? `참조 ${target.count}개` : '', target.trust ? folderStateLabel(target.trust) : '']
  .filter(Boolean).join(' · ');

function folderBadge(target) {
  if (!target) return '';
  const tip = folderBadgeTitle(target);
  return `<button type="button" class="ghost btn-sm folder-badge" data-workspace-folder="${esc(target.key)}"
    data-folder-read-only="${target.readOnly}" data-folder-primary="${esc(target.primaryCwd)}"
    aria-haspopup="dialog" aria-label="${esc(tip)}" title="${esc(tip)}">${folderBadgeContent(target)}</button>`;
}

function updateFolderBadges(includeSidebar = true) {
  const buttons = document.querySelectorAll(includeSidebar
    ? '[data-workspace-folder]' : '[data-workspace-folder]:not(#side *)');
  if (!buttons.length) return;
  const targets = new Map([...Object.values(state.recentByAgent || {}).flat().map((item) => folderTarget(item)),
    ...state.recent.map((item) => folderTarget(item)), ...state.live.map((item) => folderTarget(item)),
    ...state.terms.map((item) => folderTarget(item, true))]
    .filter((target) => target?.key).map((target) => [target.key, target]));
  for (const button of buttons) {
    const target = targets.get(button.dataset.workspaceFolder);
    if (!target) continue;
    const tip = folderBadgeTitle(target);
    if (button.title === tip) continue;
    button.title = tip;
    if (button.closest('#homeLists') && button.dataset.folderPrimary === target.primaryCwd) target.suffix = button.querySelector('.folder-short')?.textContent;
    button.dataset.folderPrimary = target.primaryCwd || '';
    button.setAttribute('aria-label', tip);
    button.innerHTML = folderBadgeContent(target);
  }
}

function positionFolderToolbox() {
  // Single folder badge lives in #bar .session-actions to avoid duplicating it inside .tool-stream-bar.
}
