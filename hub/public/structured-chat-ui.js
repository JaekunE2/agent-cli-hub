'use strict';

const structuredEndpoint = '/api/structured-chat';
const structuredLabels = { codex: 'Codex', claude: 'Claude', agy: 'Antigravity', cursor: 'Cursor' };
const structuredGet = (params, signal) => api(structuredEndpoint + '?' + new URLSearchParams(params), { requireOk: true, signal });
const structuredPost = (body, cursor) => api(structuredEndpoint + (cursor ? '?' + new URLSearchParams(cursor) : ''), { method: 'POST', body, requireOk: true });
let stopStructuredChatView = null;
const structuredStatus = {
  working: '작업 중', waiting: '입력 대기', stopping: '중단 요청 중', stopped: '중단됨',
  done: '완료', failed: '실패', uncertain: '연결이 종료됐습니다. 최근 작업 결과를 확인하세요.',
};

async function viewStructuredChat({ id, cwd = '', agent = '', group = '' }) {
  const gen = viewGen, view = $('#view');
  setBar('<h2>구조화 채팅</h2>');
  view.innerHTML = '<div class="empty" role="status">대화를 불러오는 중…</div>';
  try {
    if (id) {
      const chat = await structuredGet({ id });
      if (gen === viewGen) mountStructuredChat(view, gen, chat);
      return;
    }
    const { chats, accounts } = await structuredGet({ agent, ...(group ? { group } : {}) });
    if (gen !== viewGen) return;
    const selectOptions = entries => entries.map(({ id, label }) => `<option value="${esc(id)}">${esc(label)}</option>`).join('');
    const label = structuredLabels[agent] || '에이전트';
    setBar(`<h2>${label} 채팅</h2>`);
    view.innerHTML = `<form class="chat-me-bar" data-structured-start>
      <label class="chat-me-field">실행 계정 <select name="account">${selectOptions(accounts)}</select></label>
      <button class="primary btn-sm" ${accounts.length ? '' : 'disabled'}>새 대화</button>
      <label class="chat-me-field">이전 대화 <select name="history"><option value="">대화 선택</option>
        ${selectOptions(chats.map(chat => ({ id: chat.id, label: chat.title || '새 대화' })))}</select></label>
      <span role="status"></span></form>`;
    const form = $('form', view), status = $('[role=status]', form);
    if (!accounts.length) status.textContent = '이 CLI에 등록되었거나 현재 활성인 계정을 확인하세요.';
    form.elements.history.onchange = event => {
      if (event.target.value) select({ kind: 'structured', id: event.target.value });
    };
    form.onsubmit = async event => {
      event.preventDefault();
      const button = $('button', form);
      button.disabled = true;
      try {
        const chat = await structuredPost({ action: 'create', cwd, group, agent, account: form.elements.account.value });
        void refreshOverview();
        if (gen === viewGen) select({ kind: 'structured', id: chat.id });
      } catch (error) { status.textContent = error.message; button.disabled = false; }
    };
  } catch (error) { if (gen === viewGen) view.textContent = error.message; }
}

function mountStructuredChat(view, gen, chat) {
  chat.partial ||= '';
  const label = structuredLabels[chat.agent] || '에이전트', id = chat.id;
  setBar(`<h2>${esc(chat.title || label + ' 채팅')}</h2><button class="ghost btn-sm" type="button">대화 목록</button>`);
  $('button', $('#bar')).onclick = () => select({ kind: 'structured', agent: chat.agent, cwd: chat.cwd, group: chat.group });
  view.innerHTML = `<div class="chat-shell">
    <div class="chat-scroll"><div class="chat" data-structured-messages></div></div>
    <div class="chat-reply-bar">
      <div class="chat-conn-bar"><span class="chat-conn-pill" title="${esc(chat.cwd)}"><span>${label}</span></span></div>
      <div class="chat-me-bar" role="status" data-structured-status></div>
      <div class="chat-me-bar" data-structured-prompt hidden></div>
      <div class="att-strip" data-structured-files hidden></div>
      <form class="chat-reply-in">
        <label class="ghost icon-btn btn-sm filebtn" title="파일 첨부">${ICO.clip}<input type="file" class="fpick sr-only" aria-label="파일 첨부" multiple></label>
        <textarea rows="1" aria-label="메시지" placeholder="메시지 입력" maxlength="100000"></textarea>
        <button class="primary chat-send-btn" aria-label="대화 전송">${ICO.send || '전송'}</button>
        <button class="ghost btn-sm" type="button" data-structured-stop hidden>중단</button>
      </form>
    </div></div>`;
  const host = $('[data-structured-messages]', view), status = $('[data-structured-status]', view);
  const prompt = $('[data-structured-prompt]', view), form = $('form', view), input = $('textarea', form);
  const send = $('.chat-send-btn', form), stop = $('[data-structured-stop]', form);
  let posting = false, updateTimer, receiver, lastPrompt;
  let rendered = 0, shownPartial = '', partialNode;
  let attachmentReady = false, attachmentLoading = false, attachmentFailed = false;
  const attached = createAttachmentStrip($('[data-structured-files]', view), chat.cwd, (ready, loading, failed) => {
    attachmentReady = ready;
    attachmentLoading = loading;
    attachmentFailed = failed;
    render();
  });
  attachFileInput($('.chat-shell', view), null, chat.cwd, { onFiles: attached.addFiles, onPaths: attached.addPaths });
  bindFilePick(form, null, chat.cwd, { onFiles: attached.addFiles });
  const working = () => ['working', 'waiting', 'stopping'].includes(chat.status);
  const cursor = () => ({ after: chat.revision, offset: chat.partial.length, status: chat.status, prompt: chat.prompt?.id || '' });
  function applyUpdate(update) {
    const { messagesFrom, messages, completedFrom, partialFrom, partial, ...fields } = update;
    const incremental = Number.isInteger(messagesFrom);
    const keep = incremental ? messagesFrom : messages.length < rendered ? 0 : rendered;
    if (keep < rendered) {
      rendered = keep;
      while (host.children.length > rendered) host.lastChild.remove();
      partialNode = null;
      shownPartial = '';
    }
    if (!incremental) {
      Object.assign(chat, update, { partial: partial || '', prompt: update.prompt || null });
      return;
    }
    if (completedFrom) messages[0].text = chat.partial.slice(0, completedFrom) + messages[0].text;
    chat.messages.length = messagesFrom;
    for (const message of messages) chat.messages.push(message);
    Object.assign(chat, fields, { partial: chat.partial.slice(0, partialFrom) + partial });
  }
  const stopReceiving = () => {
    clearTimeout(updateTimer);
    updateTimer = null;
    receiver?.abort();
    receiver = null;
  };
  const listen = async (refresh = false) => {
    if (gen !== viewGen || document.hidden || posting || receiver || updateTimer || (!refresh && !working())) return;
    const { signal } = (receiver = new AbortController());
    try {
      do {
        const update = await structuredGet({ id, ...cursor(), wait: working() ? '1' : '0' }, signal);
        if (signal.aborted || gen !== viewGen) return;
        if (update.changed !== false) applyUpdate(update);
        render();
        if (update.changed === undefined) {
          if (working()) updateTimer = setTimeout(() => { updateTimer = null; void listen(); }, 650);
          break;
        }
      } while (working() && !signal.aborted && gen === viewGen);
    } catch (error) {
      if (gen !== viewGen || signal.aborted) return;
      status.textContent = error.message;
      updateTimer = setTimeout(() => { updateTimer = null; void listen(refresh); }, 1500);
    } finally {
      if (receiver?.signal === signal) receiver = null;
    }
  };
  const visibilityChanged = () => document.hidden ? stopReceiving() : void listen(true);
  document.addEventListener('visibilitychange', visibilityChanged);
  stopStructuredChatView = () => {
    stopReceiving();
    document.removeEventListener('visibilitychange', visibilityChanged);
    stopStructuredChatView = null;
  };
  const request = async (action, params, draft = '', attachments = []) => {
    if (posting) return;
    stopReceiving();
    posting = true;
    render();
    if (action === 'send') status.textContent = '전송 중';
    let errorText;
    try {
      const next = await structuredPost({ action, id, ...params }, cursor());
      if (gen !== viewGen) return;
      applyUpdate(next);
      if (action === 'send') {
        if (input.value.trim() === draft) input.value = '';
        attached.discard(attachments);
        if (chat.revision === 1) void refreshOverview();
      }
    } catch (error) { errorText = error.message; }
    finally {
      posting = false;
      if (gen === viewGen) { render(); if (errorText) status.textContent = errorText; void listen(); }
    }
  };
  function render() {
    if (rendered < chat.messages.length || shownPartial !== chat.partial || !host.firstChild) {
      const scroller = host.parentElement;
      const stick = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop < 80;
      $(':scope > .empty', host)?.remove();
      if (rendered < chat.messages.length || !chat.partial) {
        partialNode?.remove();
        partialNode = null;
        host.insertAdjacentHTML('beforeend', chat.messages.slice(rendered).map(message =>
          `<div class="msg ${message.role === 'user' && !message.origin ? 'user' : 'assistant'}"><div class="msg-bubble"><div class="msg-body">${message.origin ? '<strong>' + (message.origin === 'dot' ? 'Dot 작업' : '스케줄 작업') + '</strong>' : ''}${md(message.text)}</div></div></div>`).join(''));
        rendered = chat.messages.length;
      }
      if (chat.partial) {
        if (!partialNode) {
          host.insertAdjacentHTML('beforeend', '<div class="msg assistant"><div class="msg-bubble"><div class="msg-body structured-live-text"></div></div></div>');
          partialNode = host.lastElementChild;
          shownPartial = '';
        }
        const body = $('.msg-body', partialNode);
        if (chat.partial.startsWith(shownPartial)) body.append(document.createTextNode(chat.partial.slice(shownPartial.length)));
        else body.textContent = chat.partial;
      }
      shownPartial = chat.partial;
      if (!host.firstChild) host.innerHTML = '<div class="empty">첫 메시지를 입력하세요.</div>';
      if (stick) scroller.scrollTop = scroller.scrollHeight;
    }
    const text = chat.error || structuredStatus[chat.status] || '';
    if (status.textContent !== text) status.textContent = text;
    send.disabled = posting || working() || attachmentLoading || attachmentFailed || (!input.value.trim() && !attachmentReady);
    stop.hidden = !working();
    stop.disabled = posting || chat.status === 'stopping';
    if (lastPrompt === chat.prompt?.id) return;
    lastPrompt = chat.prompt?.id;
    prompt.replaceChildren();
    prompt.hidden = !chat.prompt;
    if (!chat.prompt) return;
    const { id: promptId, title, buttons, suggestions, secret } = chat.prompt;
    const caption = document.createElement('span');
    caption.textContent = title;
    prompt.append(caption);
    const reply = value => request('answer', { promptId, value });
    for (const { label, value } of [...buttons, ...(suggestions || [])]) {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'ghost btn-sm'; button.textContent = label;
      button.onclick = () => reply(value);
      prompt.append(button);
    }
    if (suggestions) {
      const field = document.createElement('input'), button = document.createElement('button');
      field.type = secret ? 'password' : 'text';
      field.setAttribute('aria-label', '직접 답변');
      button.type = 'button'; button.className = 'ghost btn-sm'; button.textContent = '답변';
      button.onclick = () => reply(field.value);
      field.onkeydown = event => { if (event.key === 'Enter' && !event.isComposing) reply(field.value); };
      prompt.append(field, button);
    }
  }
  form.onsubmit = event => {
    event.preventDefault();
    if (send.disabled) return;
    const draft = input.value.trim(), files = attached.snapshot();
    const text = [...files.map(file => quotePath(file.path)), draft].filter(Boolean).join(' ');
    void request('send', { text, revision: chat.revision }, draft, files);
  };
  input.oninput = render;
  input.onkeydown = event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
      event.preventDefault();
      if (!send.disabled) form.requestSubmit();
    }
  };
  stop.onclick = () => request('stop', { revision: chat.revision });
  render();
  void listen();
}
