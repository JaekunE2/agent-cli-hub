'use strict';

const GEMINI_CHAT_API = '/api/gemini-chat';
const geminiChatPost = body => api(GEMINI_CHAT_API, { method: 'POST', body, requireOk: true });
const geminiImageUrl = (path, id = '') => GEMINI_CHAT_API + '?' + new URLSearchParams({ image: path, id, t: TOKEN });
const GEMINI_IMAGE_EXT = /\.(?:png|jpe?g|webp|heic|heif)$/i;

async function viewGeminiChat({ id, cwd = '', group = '' }) {
  const gen = viewGen;
  const view = $('#view');
  setBar('<h2>Gemini API</h2><button class="ghost btn-sm" data-gemini-history>대화 목록</button>');
  $('[data-gemini-history]', $('#bar')).onclick = () => select({ kind: 'gemini', cwd, group });
  view.innerHTML = '<div class="empty" role="status">대화를 불러오는 중…</div>';
  try {
    const result = await api(GEMINI_CHAT_API + (id ? '?id=' + encodeURIComponent(id) : ''), { requireOk: true });
    if (gen !== viewGen) return;
    if (id) {
      $('[data-gemini-history]', $('#bar')).onclick = () => select({ kind: 'gemini', cwd: result.cwd, group: result.group });
      return mountGeminiChat(view, result, gen);
    }
    const history = group ? result.chats.filter(chat => chat.group === group) : result.chats;
    $('[data-gemini-history]', $('#bar')).outerHTML = `<select class="btn-sm" data-gemini-saved aria-label="이전 대화">
      <option value="">${history.length ? '이전 대화' : '저장된 대화 없음'}</option>
      ${history.map(chat => `<option value="${esc(chat.id)}">${esc(chat.title || '새 대화')}${chat.cli ? ' · CLI로 전환됨' : ''}</option>`).join('')}
    </select>`;
    $('[data-gemini-saved]', $('#bar')).onchange = event => {
      if (event.target.value) select({ kind: 'gemini', id: event.target.value });
    };
    mountGeminiChat(view, { cwd, group, model: result.model, messages: [] }, gen, result.accounts);
  } catch (error) {
    if (gen === viewGen) {
      view.innerHTML = '<div class="empty" role="status"></div>';
      $('.empty', view).textContent = error.message;
    }
  }
}

function mountGeminiChat(view, chat, gen, accounts = []) {
  const title = $('#bar h2');
  if (title) title.innerHTML = sessionTitleHTML(chat.title || 'Gemini API');
  view.innerHTML = `<div class="chat-shell api-chat-workspace">
    <div class="chat-scroll"><h2 class="sr-only">대화 내용</h2><div class="chat" data-gemini-messages></div></div>
    <div class="chat-reply-bar">
      <div class="chat-conn-bar">
        <span class="chat-conn-pill" title="${esc(chat.cwd)}"><span>Gemini API${chat.cwd ? ` · ${esc(chat.cwd)}` : ''}</span></span>
        ${chat.cli ? '<button class="ghost btn-sm" data-gemini-open-cli>이어받은 CLI 열기</button>'
          : '<button class="ghost btn-sm" data-gemini-settings aria-expanded="false" aria-controls="gemini-cli-settings">CLI 전환 설정</button>'}
        ${chat.id ? '<button class="ghost btn-sm" type="button" data-gemini-verify>동작 검증</button>' : ''}
      </div>
      <div class="chat-me-bar" role="status" data-gemini-status hidden><span data-gemini-status-text></span><span class="typing-dots" aria-hidden="true" hidden><i></i><i></i><i></i></span></div>
      ${chat.cli ? '' : `<div class="chat-me-bar">
        ${chat.id ? '' : `<label class="chat-me-field">Gemini API 키 <select data-gemini-account>
          ${accounts.map(item => `<option value="${esc(item.id)}">${esc(item.label)}</option>`).join('')}
        </select></label>`}
        <label class="chat-me-field">현재 API 모델 <select data-gemini-model><option value="${esc(chat.model)}">${esc(chat.model)}</option></select></label>
      </div>
      <div class="chat-me-bar" id="gemini-cli-settings" hidden>
        <label class="chat-me-field">계정 · CLI <select data-chat-acc disabled><option>CLI 불러오는 중…</option></select></label>
        <label class="chat-me-field">전환할 CLI 모델 <select data-chat-model-pick></select></label>
        <label class="chat-me-field">추론 성능 <select data-chat-effort></select></label>
        <button class="primary btn-sm" disabled>CLI로 이어가기</button>
      </div>
      <div class="att-strip" data-gemini-attachments hidden></div>
      <form class="chat-reply-in">
        <label class="ghost icon-btn btn-sm filebtn" title="이미지 첨부">${ICO.clip}<input type="file" class="fpick sr-only" aria-label="이미지 첨부" accept=".png,.jpg,.jpeg,.webp,.heic,.heif" multiple></label>
        <textarea rows="1" aria-label="대화 프롬프트" placeholder="메시지 입력" maxlength="100000"></textarea>
        <button class="primary chat-send-btn" aria-label="대화 전송" title="대화 전송 (Enter)">${ICO.send || '전송'}</button>
      </form>`}
    </div>
  </div>`;
  $('[data-gemini-verify]', view)?.addEventListener('click', () => openSessionVerification(chat.id));
  const progressView = !chat.cli && window.ChatProgress?.mount($('.chat-shell',view),chat.id ? {sessionId:chat.id} : {draft:true});
  const host = $('[data-gemini-messages]', view);
  const status = $('[data-gemini-status]', view);
  const show = (message, pending = false) => {
    $('[data-gemini-status-text]', status).textContent = message;
    $('.typing-dots', status).hidden = !pending;
    status.hidden = !message;
  };
  const follow = ChatFeed.follow(host.parentElement, view.querySelector('textarea'));
  const session = chat.id || JSON.stringify([chat.cwd, chat.group]);
  const saved = ChatFeed.position('gemini:' + session);
  let firstRow = Math.min(saved?.anchor ? Number(saved.anchor.id) : Infinity, Math.max(0, chat.messages.length - 120));
  const paint = (draft = null) => {
    if (ChatFeed.defer(host, () => paint(draft))) return;
    const finish = follow('gemini:' + session, chat.messages.filter(m => m.role === 'assistant').length);
    const turns = draft ? [...chat.messages, draft] : chat.messages;
    const rows = turns.slice(firstRow).map((message, index) => `<div data-feed-row="${firstRow + index}"${message.role === 'assistant' ? ' data-feed-reply' : ''} class="msg ${message.origin ? 'assistant' : message.role}${message === draft ? ' msg-pending' : ''}">
      <div class="msg-bubble"><div class="msg-body">${message.origin ? '<strong>' + (message.origin === 'dot' ? 'Dot 작업' : '스케줄 작업') + '</strong>' : ''}${md(message.text, message.role === 'user')}
        ${(message.attachments || []).map(item => {
          const url = esc(geminiImageUrl(item.path, chat.id));
          return `<a class="gemini-chat-image artlink" data-apath="${esc(item.path)}" href="${url}" target="_blank" rel="noopener noreferrer"><img loading="lazy" src="${url}" alt="${esc(item.name)}"></a>`;
        }).join('')}
      </div></div></div>`);
    if (firstRow) rows.unshift('<button type="button" class="ghost btn-sm" data-gemini-older>이전 메시지 더 보기</button>');
    ChatFeed.patch(host, rows.length ? rows : ['<div class="empty">Gemini API에 첫 메시지를 보내세요.</div>']);
    const older = $('[data-gemini-older]', host);
    if (older) older.onclick = () => {
      firstRow = Math.max(0, firstRow - 120);
      paint(draft);
    };
    hydrateSessionReferenceLinks(host);
    finish();
  };
  paint();
  if (chat.cli) {
    show(chat.cli.deliveryError ? `CLI가 열렸지만 맥락 전달을 확인하지 못했습니다. ${chat.cli.deliveryError}${chat.cli.handoffFile ? ' · ' + chat.cli.handoffFile : ''}` : 'CLI로 전환된 대화입니다.');
    $('[data-gemini-open-cli]', view).onclick = () => {
      const term = state.terms.find(item => String(item.id) === String(chat.cli.termId) && item.startedAt === chat.cli.startedAt && item.exited === null);
      if (term) return openResumedTerm(term, { kind: chat.cli.agent, resume: chat.cli.sessionId }, chat.cli.deliveryError ? 'split' : 'chat');
      if (chat.cli.sessionId) return select({ kind: 'recent', id: chat.cli.sessionId }, 'chat');
      show('이어받은 CLI 세션을 찾을 수 없습니다.');
    };
    return;
  }
  const form = $('form', view);
  const input = $('textarea', form);
  const send = $('.chat-send-btn', form);
  const toggle = $('[data-gemini-settings]', view);
  const settings = $('#gemini-cli-settings', view);
  const account = $('[data-gemini-account]', view);
  const model = $('[data-gemini-model]', view);
  const getAccount = () => account?.value || chat.account;
  let pending = false;
  let attachmentReady = false, attachmentLoading = false, attachmentFailed = false;
  const hasDraft = () => Boolean(input.value.trim() || attachmentReady);
  let syncSwitchLabel = () => {};
  const syncSend = () => {
    send.disabled = pending || attachmentLoading || attachmentFailed || !getAccount() || !hasDraft();
    syncSwitchLabel();
  };
  const history = window.bindPromptHistory?.(input, session, {
    onChange: syncSend,
    getHistory: () => chat.messages.filter(m => m.role === 'user').slice(-100).reverse().map(m => m.text),
  });
  const strip = $('[data-gemini-attachments]', view);
  const attached = createAttachmentStrip(strip, chat.cwd, (ready, loading, failed) => {
    attachmentReady = ready;
    attachmentLoading = loading;
    attachmentFailed = failed;
    syncSend();
  }, { toPath: uploadChatFile, pathThumbnail: path => (chat.id || /[\\/]uploads[\\/]/i.test(path)) ? geminiImageUrl(path, chat.id) : '' });
  const addFiles = files => {
    if (pending || !getAccount()) return;
    const usable = [...files].filter(file => GEMINI_IMAGE_EXT.test(file.name) && file.size > 0 && file.size <= 12_000_000);
    if (usable.length !== files.length || !usable.length) show('PNG, JPEG, WebP, HEIC 또는 HEIF 이미지를 12MB 이하로 첨부하세요.');
    attached.addFiles(usable);
  };
  const addPaths = paths => {
    if (pending || !getAccount()) return;
    const usable = paths.filter(path => typeof path === 'string' && GEMINI_IMAGE_EXT.test(path));
    if (usable.length !== paths.length) show('이미지 파일을 첨부하세요.');
    attached.addPaths(usable);
  };
  attachFileInput($('.chat-shell', view), null, chat.cwd, { onFiles: addFiles, onPaths: addPaths });
  bindFilePick(form, null, chat.cwd, { onFiles: addFiles });
  const loadModels = async () => {
    const selected = getAccount();
    if (!selected) return show('AI 사용량에서 Gemini API 키를 등록하세요.');
    try {
      const { models } = await api(GEMINI_CHAT_API + '?account=' + encodeURIComponent(selected), { requireOk: true });
      if (gen !== viewGen || selected !== getAccount() || !models?.length) return;
      const current = model.value;
      const choices = chat.id && !models.some(item => item.id === current) ? [{ id: current, label: current }, ...models] : models;
      model.replaceChildren(...choices.map(item => new Option(item.label, item.id)));
      if (choices.some(item => item.id === current)) model.value = current;
    } catch (error) { if (gen === viewGen) show(error.message); }
  };
  if (account) account.onchange = loadModels;
  void loadModels();
  const setBusy = value => {
    pending = value;
    toggle.disabled = settings.inert = strip.inert = model.disabled = value;
    $('.fpick', form).disabled = value;
    if (account) account.disabled = value;
    input.readOnly = value;
    syncSend();
  };
  const run = async (body, message, done, draft = null) => {
    if (pending || attachmentLoading || attachmentFailed) return;
    setBusy(true);
    if (draft) paint(draft);
    show(message, true);
    try {
      await progressView?.ready?.();
      if (!chat.id && progressView?.enabled?.()) {
        const created = await geminiChatPost({action:'create',account:getAccount(),model:body.model,cwd:chat.cwd,group:chat.group});
        await progressView.bind(created.id);
        chat=created;
      }
      const result = await geminiChatPost(chat.id ? { ...body, id: chat.id, revision: chat.messages.length }
        : { ...body, action: 'start', account: getAccount(), cwd: chat.cwd, group: chat.group });
      if (gen === viewGen) { show(''); done(result); }
    } catch (error) {
      if (gen === viewGen) { show(error.message); paint(); }
    } finally {
      if (gen === viewGen) setBusy(false);
    }
  };
  const slash = typeof bindSlashPicker === 'function' && bindSlashPicker(input,
    () => ({agent:'gemini',cwd:chat.cwd}), () => form.requestSubmit(), {showButton:false,hubOnly:true});
  form.onsubmit = event => {
    event.preventDefault();
    if (slash && slash.dispatch()) return;
    const text = input.value.trim();
    if (!hasDraft() || !getAccount()) return;
    const files = attached.snapshot();
    const first = !state.sel.id;
    run({ action: 'send', text, model: model.value, attachments: files.map(item => item.path) }, 'Gemini API 응답을 기다리는 중…', result => {
      chat = result;
      history?.sent(text, { preserveNewerDraft: true });
      ChatFeed.clearSent(input, host);
      attached.discard(files);
      if (first) { void refreshOverview(); return select({ kind: 'gemini', id: chat.id }); }
      paint();
      if (!ChatFeed.locked(host)) input.focus({ preventScroll: true });
    }, { role: 'user', text, attachments: files });
  };
  input.addEventListener('input', syncSend);
  window.bindEnterSubmit(input, () => { if (!send.disabled) form.requestSubmit(); });
  syncSwitchLabel = mountGeminiSettings(toggle, settings, hasDraft, choices => {
    if (!chat.messages.length) return show('먼저 Gemini API로 대화하세요.');
    run({ action: 'handoff', ...choices, followUp: input.value.trim(), attachments: attached.snapshot().map(item => item.path) }, 'CLI를 열고 대화 맥락을 전달하는 중…', result => {
      if (!state.terms.some(term => String(term.id) === String(result.term.id))) state.terms.push(result.term);
      if (result.deliveryError) return select({ kind: 'gemini', id: chat.id });
      openResumedTerm(result.term, { kind: result.account.agent, resume: result.convertedSessionId }, 'chat');
    });
  }, show);
  syncSend();
  input.focus({ preventScroll: true });
}
