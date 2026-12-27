'use strict';

let slashPickerId = 0;

function slashDraftToken(input) {
  const value = input.value;
  const end = input.selectionStart ?? value.length;
  if (input.selectionEnd != null && input.selectionEnd !== end) return null;
  const start = value.lastIndexOf('/', end - 1);
  if (start < 0 || start >= end || (start && !/\s/.test(value[start - 1]))) return null;
  const query = value.slice(start + 1, end);
  if (!/^[\p{L}\p{N}_.:-]*$/u.test(query)) return null;
  const inline = /\S/.test(value.slice(0, start)) || /\S/.test(value.slice(end));
  return { query: query.toLowerCase(), start, end, inline };
}

// onCommand(command, kind): the composer turns a leading slash command into a badge (kind 'Hub' | 'CLI');
// it is called with no command when the input holds none, so the composer can also handle @mentions.
// canPick(): false while a command badge is already set, so the menu stays closed.
function bindSlashPicker(input, getContext, submit, { showButton = true, onCommand = null, canPick = null, hubOnly = false } = {}) {
  if (typeof slashCatalog !== 'function' || typeof runHubSlash !== 'function') return null;
  const row = input.parentElement;
  row.classList.add('slash-anchor');
  const button = showButton ? document.createElement('button') : null;
  if (button) {
    button.type = 'button';
    button.className = 'ghost btn-sm slash-trigger';
    button.textContent = '/';
    button.title = '명령어 열기';
    button.setAttribute('aria-label', '명령어 열기');
    button.setAttribute('aria-haspopup', 'listbox');
    input.before(button);
  }
  const menu = document.createElement('div');
  menu.className = 'slash-menu';
  menu.id = `slash-menu-${++slashPickerId}`;
  menu.setAttribute('role', 'listbox');
  menu.setAttribute('aria-label', '명령어');
  menu.hidden = true;
  menu.tabIndex = 0;
  input.setAttribute('aria-controls', menu.id);
  input.setAttribute('aria-haspopup', 'listbox');
  button?.setAttribute('aria-controls', menu.id);
  button?.setAttribute('aria-expanded', 'false');
  input.setAttribute('aria-autocomplete', 'list');
  row.append(menu);

  let discoveryKey = '', loadedKey = '', discovered = [], choices = [], active = 0, pending = false, requestId = 0;
  let openedByButton = false, composing = false;
  const requestQuery = () => {
    const { agent, term, sid } = getContext();
    const query = new URLSearchParams({ agent });
    if (term?.id) query.set('termId', term.id);
    if (sid) query.set('sid', sid);
    return String(query);
  };
  const common = new Set(['calendar','todo','app','resume','notice','usage','gpu','mcp','skills','snippet','schedule']);
  const supported = entry => !hubOnly || (entry.hub && (common.has(entry.name) ||
    (getContext().agent === 'local' && ['model','android'].includes(entry.name))));
  const catalog = () => slashCatalog(getContext().agent, requestQuery() === loadedKey ? discovered : []).filter(supported);
  const show = visible => {
    if (menu.hidden === !visible) return;
    menu.hidden = !visible;
    button?.setAttribute('aria-expanded', String(visible));
    if (!visible) input.removeAttribute('aria-activedescendant');
  };
  const close = () => { if (loadedKey) discoveryKey = ''; openedByButton = false; show(false); };
  const setActive = (index, scroll = false) => {
    active = index;
    for (const [i, el] of [...menu.querySelectorAll('[role=option]')].entries()) {
      el.setAttribute('aria-selected', String(i === index));
    }
    const selected = menu.querySelector('[aria-selected=true]');
    if (selected) {
      input.setAttribute('aria-activedescendant', selected.id);
      menu.setAttribute('aria-activedescendant', selected.id);
    }
    else input.removeAttribute('aria-activedescendant');
    if (scroll) selected?.scrollIntoView({ block: 'nearest' });
  };
  const render = () => {
    const query = openedByButton ? '' : slashDraftToken(input)?.query;
    if (query === undefined || (document.activeElement !== input && document.activeElement !== menu) || composing) return show(false);
    const pickMode = canPick ? canPick() : true;
    if (!pickMode) return show(false);
    const onlyComposable = pickMode === 'composable';
    const matches = item => (!onlyComposable || (typeof isComposableSlash === 'function' && isComposableSlash(item)))
      && [item.command.slice(1), ...(item.aliases || []), item.description || '']
        .some(text => text.toLowerCase().includes(query));
    choices = catalog().filter(matches).sort((a, b) => {
      if (a.hub !== b.hub) return a.hub ? -1 : 1;
      return Number(b.command.slice(1).toLowerCase().startsWith(query)) - Number(a.command.slice(1).toLowerCase().startsWith(query));
    });
    if (!choices.length) return show(false);
    const { agent } = getContext();
    menu.innerHTML = choices.map((entry, i) => {
      const heading = i === 0 || choices[i - 1].hub !== entry.hub
        ? `<div class="slash-group" aria-hidden="true">${entry.hub ? 'Hub' : esc(providerName(agent))}</div>` : '';
      return `${heading}<div role="option" id="${menu.id}-${i}" data-index="${i}" class="slash-option">
        <strong translate="no">${esc(entry.command)}</strong><span>${esc(entry.description || '')}</span>${entry.hub ? '<small>' + (['dot','nb','before','after','compare'].includes(entry.name) ? '명령' : ['usage','gpu','mcp','skills','resume'].includes(entry.name) ? '이동' : '열기') + '</small>' : entry.tui ? '<small>터미널</small>' : entry.customSnippet ? '<small>스니펫</small>' : ''}
      </div>`;
    }).join('');
    show(true);
    const exact = choices.findIndex(entry => entry === hubSlashEntry(query) || entry.command.slice(1).toLowerCase() === query);
    setActive(Math.max(0, exact), exact > 0);
  };
  const load = () => {
    if (hubOnly || !Object.hasOwn(nativeSlashCommands, getContext().agent)) return;
    const signature = requestQuery();
    if (signature === discoveryKey) return;
    discoveryKey = signature;
    loadedKey = '';
    const request = ++requestId;
    api('/api/slash-commands?' + signature, { requireOk: true }).then(result => {
      if (request !== requestId || signature !== discoveryKey || !input.isConnected) return;
      loadedKey = signature;
      discovered = result.commands || [];
      if (!menu.hidden && slashDraftToken(input)) render();
      else syncCommand();
    }).catch(() => { if (request === requestId && signature === discoveryKey) discoveryKey = ''; });
  };
  const choose = (index, complete = false) => {
    const entry = choices[index];
    if (!entry) return;
    const token = openedByButton ? null : slashDraftToken(input);
    close();
    input.focus();
    if (entry.command === '/goal' && getContext().agent === 'codex' && onCommand) {
      const objective = token ? (input.value.slice(0, token.start) + input.value.slice(token.end)).trim() : input.value.trim();
      input.value = `/goal ${objective}`;
      onCommand('/goal', 'CLI');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    if (token?.inline) {
      const insertText = entry.snippet || entry.command;
      const space = /\s/.test(input.value.charAt(token.end)) ? '' : ' ';
      input.setRangeText(insertText + space, token.start, token.end, 'end');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      close();
      return;
    }
    if (entry.snippet) {
      const rest = token ? (input.value.slice(0, token.start) + input.value.slice(token.end)).trim() : input.value.trim();
      input.value = [entry.snippet, rest].filter(Boolean).join(' ');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      if (!complete && !rest) submit();
      return;
    }
    const pickMode = canPick ? canPick() : true;
    if (pickMode === 'composable' && onCommand && typeof isComposableSlash === 'function' && isComposableSlash(entry)) {
      const rest = token ? (input.value.slice(0, token.start) + input.value.slice(token.end)).trimStart() : input.value.trimStart();
      input.value = `${entry.command} ${rest}`;
      onCommand(entry.command, entry.hub ? 'Hub' : 'CLI');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    input.value = entry.command + (complete || entry.takesArgs ? ' ' : '');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    if (!complete && !entry.takesArgs) submit();
  };
  input.addEventListener('input', () => {
    if (composing) return;
    if (!slashDraftToken(input)) return close();
    load();
    openedByButton = false;
    render();
  });
  input.addEventListener('compositionstart', () => { composing = true; show(false); });
  input.addEventListener('compositionend', () => {
    composing = false;
    if (slashDraftToken(input)) { load(); render(); }
  });
  input.addEventListener('blur', e => { if (e.relatedTarget !== menu) close(); });
  menu.addEventListener('blur', e => { if (e.relatedTarget !== input) close(); });
  button?.addEventListener('pointerdown', event => event.preventDefault());
  button?.addEventListener('click', () => {
    if (!menu.hidden) return close();
    input.focus();
    if (!input.value) {
      input.value = '/';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    openedByButton = true;
    load();
    render();
  });
  menu.addEventListener('pointerdown', event => event.preventDefault());
  menu.addEventListener('click', event => {
    const item = event.target.closest('[data-index]');
    if (item) choose(Number(item.dataset.index));
  });
  const navigate = event => {
    if ((composing || event.isComposing || event.keyCode === 229)
        && event.code === 'Enter' && slashDraftToken(input)) {
      event.stopImmediatePropagation();
      return;
    }
    if (menu.hidden || event.isComposing || event.keyCode === 229 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    const { key } = event;
    if (!['ArrowDown', 'ArrowUp', 'Escape', 'Enter', 'Tab'].includes(key)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.repeat && key === 'Enter') return;
    if (key === 'Escape') { close(); input.focus({ preventScroll:true }); }
    else if (key === 'Tab' || key === 'Enter') choose(active, key === 'Tab');
    else setActive((active + (key === 'ArrowDown' ? 1 : -1) + choices.length) % choices.length, true);
  };
  input.addEventListener('keydown', navigate, true);
  menu.addEventListener('keydown', navigate, true);
  function syncCommand() {
    if (!onCommand || composing) return;
    const raw = input.value.trimStart();
    const token = raw.startsWith('/') && raw.match(/^\/\S+/)?.[0];
    const parsed = token && slashInput(token);
    let command, kind;
    if (parsed) {
      if (hubSlashEntry(parsed.key)) { command = token; kind = 'Hub'; }
      else if (catalog().some(item => !item.hub && item.command.toLowerCase() === '/' + parsed.key)) { command = token; kind = 'CLI'; }
    }
    if (parsed && !command && !loadedKey && /^\/\S+\s/.test(raw)) load();
    onCommand(command, kind);
  }
  return {
    syncCommand,
    native: value => nativeSlashEntry(value, catalog()),
    // getValue/clear let the composer pass the full draft (command badge + text) and clear both
    dispatch(getValue = () => input.value, clear = null) {
      const value = getValue();
      const parsed = slashInput(value);
      const entry = parsed && hubSlashEntry(parsed.key);
      if (!entry || !supported(entry)) return false;
      if (pending) return true;
      close();
      pending = true;
      const current = () => input.isConnected && getValue() === value;
      const ctx = getContext();
      Promise.resolve().then(() => {
        if (current()) return runHubSlash(entry, parsed.args, ctx, current);
      }).then(() => {
        if (!current()) return;
        if (clear) clear(); else input.value = '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
      }).catch(error => toast(error.message, 5000, 'danger')).finally(() => { pending = false; });
      return true;
    },
    close,
  };
}
