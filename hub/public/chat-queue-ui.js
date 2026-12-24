'use strict';

const chatQueueLabels = {
  queued: '전송 대기',
  submitting: 'CLI 제출 시도',
  'not-sent': '미전송',
  uncertain: '전달 여부 확인 필요',
};

// Serialize submissions, not the agent's replies. Never borrow the current draft.
const chatOutboxes = new Map();
function stageChatSend(key, job, retry) {
  const list = chatOutboxes.get(key) || [];
  chatOutboxes.set(key, list);
  if (retry) list.unshift(job);
  else list.push(job);
  if (list[0] !== job) {
    job.entry.waiting = true;
    job.ready = new Promise(resolve => { job.release = resolve; });
  }
  if (job.host) {
    const hints = job.host._liveChatHints ||= [];
    const firstWaiting = retry ? hints.findIndex(item => item.waiting) : -1;
    if (firstWaiting >= 0) hints.splice(firstWaiting, 0, job.entry);
    else hints.push(job.entry);
    paintChatPending(job.host);
  }
}
function advanceChatSend(key, done) {
  const list = chatOutboxes.get(key);
  if (!list) return;
  if (done && list[0] === done) list.shift();
  if (!list.length) return chatOutboxes.delete(key);
  if (chatSendRecovery.has(key)) {
    list[0].entry.held = true;
    paintChatPending(list[0].host);
    return;
  }
  const next = list[0];
  if (next.release) {
    next.entry.waiting = next.entry.held = false;
    paintChatPending(next.host);
    next.release();
    delete next.release;
  }
}
function attachChatOutbox(key, host) {
  if (!host) return;
  for (const job of chatOutboxes.get(key) || []) {
    job.host = host;
    const hints = host._liveChatHints ||= [];
    if (!hints.includes(job.entry)) hints.push(job.entry);
  }
  if (chatOutboxes.has(key)) paintChatPending(host);
}

let chatQueuePanelId = 0;
function mountChatQueue(root, chatHost) {
  const endpoint = '/api/term/chat-queue';
  const id = `chat-queue-${++chatQueuePanelId}`;
  root.innerHTML = `<section id="${id}" class="chat-queue-panel" aria-label="메시지 전송 대기열" hidden>
    <p class="ums" role="status" data-queue-note></p><ol class="chat-queue-list"></ol>
  </section><button type="button" class="ghost btn-sm" data-chat-queue aria-controls="${id}" aria-expanded="false"><span></span>${ICO.chevDown || ''}</button>`;
  const toggle = $('[data-chat-queue]', root);
  const toggleLabel = $('span', toggle);
  const panel = $('.chat-queue-panel', root);
  const note = $('[data-queue-note]', root);
  const list = $('.chat-queue-list', root);
  let termId, summary, rendered, lastRead = 0, revision = 0, reading = false, changing = false;

  function label(count) {
    toggleLabel.textContent = count ? `${'전송 대기'} · ${count}` : '전송 대기';
    if (!count) {
      if (root.contains(document.activeElement)) $('[data-chat-prompt]', root.parentElement)?.focus({ preventScroll: true });
      expand(false);
    }
    root.hidden = !count;
  }

  function render({ items, live }) {
    label(items.length);
    const paused = ['not-sent', 'uncertain'].includes(items[0]?.state);
    note.textContent = paused && items.length > 1 ? '첫 메시지를 처리하면 다음 메시지가 이어서 전송됩니다.' : '';
    note.hidden = !note.textContent;
    const rows = items.map((item, index) => {
      const blocked = ['not-sent', 'uncertain'].includes(item.state);
      const sendNow = live && ['queued', 'not-sent'].includes(item.state);
      const time = item.at ? new Date(item.at).toLocaleTimeString() : '';
      return `<li data-queue-id="${esc(item.id)}" data-state="${esc(item.state)}">
        <div class="chat-queue-row">
          <span class="ums">${esc(item.afterTurn && item.state==='queued' ? '작업 완료 후 실행' : chatQueueLabels[item.state] || item.state)}${time ? ` · ${esc(time)}` : ''}</span>
          ${item.state !== 'submitting' ? '<button type="button" class="ghost btn-sm" data-queue-action="skip">제거</button>' : ''}
        </div>
        <div class="chat-queue-text">${esc(item.text)}</div>
        ${item.error ? `<p class="ums">${esc(item.error)}</p>` : ''}
        ${sendNow || blocked ? `<div class="chat-queue-actions">
          ${blocked || (live && !item.afterTurn && item.state==='queued') ? '<button type="button" class="btn-sm" data-queue-action="trace">전송 원인 추적</button>' : ''}
          ${live && /CLI 입력창/.test(item.error || '') ? '<button type="button" class="btn-sm" data-queue-action="inspect">터미널 확인</button>' : ''}
          ${sendNow ? '<button type="button" class="btn-sm" data-queue-action="send-now">즉시 보내기</button>' : ''}
          ${live && item.state === 'uncertain' ? '<button type="button" class="btn-sm" data-queue-action="retry">다시 전송</button>' : ''}
          ${index === 0 && item.canRecover ? '<button type="button" class="btn-sm primary" data-queue-action="recover">새 세션에서 이어서 전송</button>' : ''}
          ${item.state === 'uncertain' ? '<button type="button" class="btn-sm" data-queue-action="confirm">받은 것으로 표시</button>' : ''}
        </div>` : ''}
      </li>`;
    });
    const html = rows.join('');
    if (html === rendered) return;
    if (ChatFeed.defer(list, () => load())) return;
    const focused = list.contains(document.activeElement) && document.activeElement;
    const rowId = focused && focused.closest('[data-queue-id]')?.dataset.queueId;
    const scroll = panel.scrollTop;
    ChatFeed.patch(list, rows);
    rendered = html;
    panel.scrollTop = scroll;
    if (focused) {
      const next = [...list.children].find(row => row.dataset.queueId === rowId)?.querySelector(`[data-queue-action="${focused.dataset.queueAction}"]`);
      (next || toggle).focus({ preventScroll: true });
    }
  }

  async function load(action, row) {
    if (!termId || changing || (!action && reading)) return;
    const request = ++revision;
    const currentTerm = termId;
    const queued = chatHost?._liveChatHints?.filter(item => item.queueId && item.termId === termId) || [];
    const current = () => root.isConnected && request === revision && currentTerm === termId;
    reading = true;
    changing = Boolean(action);
    lastRead = Date.now();
    if (action) list.setAttribute('aria-busy', 'true');
    try {
      const response = action
        ? await api(endpoint, { requireOk: true, method: 'POST', body: { termId, id: row.dataset.queueId, expectedState: row.dataset.state, action } })
        : await api(`${endpoint}?term=${encodeURIComponent(termId)}`, { requireOk: true });
      if (current()) {
        for (const hint of queued) {
          const item = response.items.find(x => x.id === hint.queueId);
          if (item) {
            hint.queueLabel = item.state==='queued' ? (item.afterTurn ? '작업 완료 후 실행' : '허브 접수 · CLI 전달 대기') : chatQueueLabels[item.state];
          } else if (response.receipt?.id === hint.queueId && response.receipt.state === 'confirmed') {
            delete hint.queueId;
            delete hint.queueLabel;
            hint.until = Date.now() + 30000;
          } else {
            removePendingChatMessage(chatHost, hint);
          }
        }
        if (queued.length) chatHost._triggerPoll?.();
        render(response);
        if (action) window.hubSakuga?.reveal?.(list,'[data-queue-id]');
      }
      if (action) {
        void refreshOverview();
        if (response.recoveredTerm && current()) {
          openResumedTerm(response.recoveredTerm, { kind: 'codex' }, 'chat');
          toast('남아 있는 대화 이력과 메시지를 새 Codex 세션에 전달했습니다.');
        }
      }
    } catch (error) {
      if (current()) {
        note.hidden = false;
        note.textContent = error.message;
      }
    } finally {
      if (request === revision) {
        reading = changing = false;
        list.removeAttribute('aria-busy');
      }
    }
  }

  function expand(open) {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) {
      root.hidden = false;
      void load();
    }
  }
  toggle.onclick = () => expand(panel.hidden);
  list.onclick = async event => {
    const button = event.target.closest('[data-queue-action]');
    if (!button || changing) return;
    const row = button.closest('[data-queue-id]');
    const action = button.dataset.queueAction;
    if(action==='trace'){
      const term=state.terms.find(t=>String(t.id)===String(termId));
      return openChatTerminalControls(term,String(termId),text=>stageReviewInChat(text,[],{kind:'term',id:termId}),true);
    }
    if (action === 'inspect') return select({ kind: 'term', id: String(termId) }, IS_MOBILE ? 'screen' : 'split');
    if (action === 'retry' && row.dataset.state === 'uncertain'
      && !await confirmHubMessage('CLI가 이미 받았을 수 있습니다. 대화를 확인한 뒤 다시 전송할까요?')) return;
    if (action === 'skip') {
      const prompt = row === list.firstElementChild && list.children.length > 1
        ? '이 메시지를 대기열에서 제외하고 다음 메시지로 진행할까요?'
        : '이 메시지를 대기열에서 제외할까요?';
      if (!await confirmHubMessage(prompt)) return;
    }
    if (!changing && list.contains(row)) void load(action, row);
  };
  root.openQueue = () => { expand(true); toggle.focus({ preventScroll: true }); };
  return term => {
    if (String(term?.id || '') !== termId) {
      termId = root.dataset.queueTerm = String(term?.id || '');
      ++revision;
      reading = changing = false;
      list.removeAttribute('aria-busy');
      list.innerHTML = rendered = '';
      note.textContent = '';
      expand(false);
      summary = '';
    }
    const state = term?.queuedChatState;
    const count = term?.queuedChatCount || 0;
    const next = `${state}:${count}`;
    if (summary !== next) { summary = next; label(count); lastRead = 0; }
    if ((!panel.hidden || chatHost?._liveChatHints?.some(item => item.queueId)) && Date.now() - lastRead >= 2500) void load();
  };
}

async function openChatQueue(termId) {
  const find = () => [...document.querySelectorAll('[data-chat-queue-host]')]
    .find(root => root.dataset.queueTerm === String(termId) && root.getClientRects().length);
  if (!find()) await select({ kind: 'term', id: termId }, 'chat', true);
  find()?.openQueue();
}
