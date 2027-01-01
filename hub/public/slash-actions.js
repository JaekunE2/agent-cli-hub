'use strict';

function slashCalendarFields(input) {
  const tokens = input.split(/\s+/).filter(Boolean);
  let date = todayStr();
  if (/^(?:오늘|내일|모레|today|tomorrow)$/i.test(tokens[0])) {
    const at = new Date();
    const day = tokens.shift().toLowerCase();
    at.setDate(at.getDate() + (/^모레$/.test(day) ? 2 : /^(?:내일|tomorrow)$/.test(day) ? 1 : 0));
    date = ymd(at);
  } else if (/^\d{4}-\d{2}-\d{2}$/.test(tokens[0])) {
    date = tokens.shift();
    const parsed = new Date(date + 'T00:00:00');
    if (Number.isNaN(+parsed) || ymd(parsed) !== date) throw new Error('날짜를 YYYY-MM-DD 형식으로 입력하세요.');
  }
  return { date, tokens };
}

async function openSlashSchedule(args, ctx, isCurrent, proposal) {
  if (!['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)) {
    throw new Error('스케줄 등록은 Hub가 실행 중인 PC에서 사용할 수 있습니다.');
  }
  const [schedules, { projects }] = await Promise.all([scheduleRequest(), api('/api/projects', { requireOk: true })]);
  if (!isCurrent()) return;
  const task = ctx.term?.projectTask;
  const project = projects.find(p => p.id === task?.projectId || p.sessionIds?.includes(ctx.sid)
    || (ctx.term && p.termIds?.some(id => String(id) === String(ctx.term.id))));
  const projectTask = project?.tasks?.find(t => t.id === task?.taskId);
  const capabilities = schedules.capabilities.cli;
  if (proposal && !capabilities.some(cli => cli.id === ctx.agent)) {
    throw new Error('이 세션의 CLI는 스케줄을 지원하지 않습니다.');
  }
  openScheduleForm({
    projects, capabilities, support:schedules.capabilities, activateOnSave: schedules.capabilities.activateOnSave, defaults: {
      name: (proposal?.name || args.trim().split('\n')[0]).slice(0, 120), prompt: args, trigger: proposal?.trigger, target: {
        cwd: ctx.cwd, cli: capabilities.some(cli => cli.id === ctx.agent) ? ctx.agent : undefined,
        accountId: ctx.accountId || undefined,
        sessionId: ctx.sid, termId: ctx.term?.exited === null ? ctx.term.id : '',
        sessionLabel: ctx.term ? termLabel(ctx.term) : ctx.sid ? sessionLabel(recentSession(ctx.sid) || { sessionId: ctx.sid }) : '',
        projectId: project?.id, version: projectTask?.version ?? project?.versions?.at(-1)?.number, taskId: projectTask?.id,
      },
    },
  });
}

window.openDotScheduleProposal = async function (proposal) {
  const id = /^t:(\d+)$/i.exec(proposal.target)?.[1];
  if (!id || typeof proposal.prompt !== 'string' || !proposal.prompt.trim() || proposal.prompt.length > 16000 ||
      typeof proposal.name !== 'string' || !proposal.name.trim() || !proposal.trigger) {
    throw new Error('예약 초안의 실행 세션, 이름, 작업 내용과 주기를 확인하세요.');
  }
  const { terms } = await api('/api/overview', { requireOk: true });
  const term = terms?.find(t => String(t.id) === id && t.exited === null && !t.operator);
  if (!term) throw new Error('예약하려는 세션이 열려 있지 않습니다.');
  await scheduleRequest('/preview', { method: 'POST', body: { trigger: proposal.trigger } });
  await openSlashSchedule(proposal.prompt, {
    term, cwd: term.cwd, agent: term.agent, sid: term.sessionId, accountId: term.account?.id || 'default',
  }, () => true, proposal);
};

async function runHubSlash(entry, args, ctx, isCurrent) {
  switch (entry.name) {
    case 'schedule': return openSlashSchedule(args, ctx, isCurrent);
    case 'calendar': {
      const { date, tokens } = slashCalendarFields(args);
      const time = /^(?:[01]?\d|2[0-3]):[0-5]\d$/.test(tokens[0]) ? tokens.shift().padStart(5, '0') : '';
      return calEventDialog({ date, time, title: tokens.join(' ') });
    }
    case 'todo': {
      const { date, tokens } = slashCalendarFields(args);
      const tags = tokens.filter(token => token.startsWith('#'));
      return calTaskDialog(date, { title: tokens.filter(token => !token.startsWith('#')).join(' '), tags: tags.join(' ') });
    }
    case 'app': return window.openAppSlash(args, ctx.cwd, isCurrent);
    case 'branch': {
      if (!ctx.sid) throw new Error('대화 기록이 생긴 세션에서 분기할 수 있습니다.');
      return openBranchDialog({ sid: ctx.sid, agent: ctx.agent, cwd: ctx.cwd });
    }
    case 'switch': {
      if (!ctx.sid && !ctx.term?.id) throw new Error('전환할 세션을 먼저 선택하세요.');
      return openSwitch(ctx.sid || '', ctx.term?.id);
    }
    case 'new': return openNewTermDrawer(ctx.cwd, null, ctx.agent);
    case 'resume': return openCommandPalette(args);
    case 'usage': return select({ kind: 'usage', provider: ctx.agent || ctx.term?.agent });
    case 'gpu': return select({ kind: 'gpu' });
    case 'notice': return openSlashNotice(args);
    case 'mcp':
    case 'skills': return select({ kind: 'vault', tab: entry.name });
    case 'android': return ctx.openChatAction('android', args);
    case 'model': return ctx.openChatAction('settings', args);
    case 'sidechat': return ctx.openChatAction('sidechat', args);
    case 'dot': return runSlashDot(args, ctx);
    case 'nb': return runSlashNotebook(args, ctx);
    case 'snippet': return openSlashSnippetsDrawer(args);
  }
}

function openSlashChatAction(action, args, barHost, chatHost) {
  if (action === 'sidechat' && chatHost?._openSideChat) return chatHost._openSideChat(args);
  const settings = barHost?.querySelector('[data-chat-settings]');
  if (action === 'settings' && settings) {
    if (settings.getAttribute('aria-expanded') === 'false') settings.click();
    barHost.querySelector('[data-chat-model-pick]')?.focus();
    return;
  }
  throw new Error('채팅 창을 먼저 열어 주세요.');
}

async function runSlashDot(rawArgs, ctx = {}) {
  const txt = String(rawArgs || '').trim();
  if (!txt) {
    if (window.openRelayFloat) return window.openRelayFloat('dot');
    return select({ kind: 'dots' });
  }
  const withHere = /^--here(\s+|$)/i.test(txt);
  const message = withHere ? txt.replace(/^--here\s*/i, '').trim() : txt;
  const termId = ctx.term?.id || (state.sel?.kind === 'term' ? state.sel.id : '');
  if (withHere && termId) {
    toast('현재 세션 내용과 함께 Dot에 전달 중…', 2500);
    const r = await api('/api/dots/handoff-session', { method: 'POST', requireOk: true, body: { termId, note: message, replyBack: true } });
    if (r.error) throw new Error(r.error);
    return toast('Dot에 전달했습니다 (답장이 오면 이 세션에도 자동 반환됩니다)');
  }
  toast('Dot에 지시 전송 중…', 2500);
  const r = await api('/api/dots/send', { method: 'POST', requireOk: true, body: { message, ...(termId ? { replyTermId: termId } : {}) } });
  if (r.error) throw new Error(r.error);
  toast(termId ? 'Dot에 전달했습니다 (답장이 오면 이 세션에도 자동 반환됩니다)' : 'Dot에 지시를 전달했습니다');
}

async function runSlashNotebook(rawArgs) {
  const txt = String(rawArgs || '').trim();
  if (!txt) return select(window.HubPlugins?.views?.notebook ? { kind: 'notebook' } : { kind: 'apps', id: 'gemini-notebook' });
  const nbBase = state.webApps ? hubWebAppBase('gemini-notebook') : 'http://127.0.0.1:4788';
  const nbFetch = async (p, body = null) => {
    const res = await actionFetch(`${nbBase}${p}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const j = await res.json().catch(() => ({}));
    if (!res.ok || j.ok === false) throw new Error(j.error || `HTTP ${res.status}`);
    return j;
  };
  const parts = txt.split(/\s+/);
  const sub = parts[0].toLowerCase();
  if (sub === 'create' || sub === '생성') {
    const name = txt.slice(parts[0].length).trim();
    if (!name) throw new Error('사용법: /nb create <노트북 이름>');
    const r = await nbFetch('/api/notebooks', { displayName: name });
    toast(`새 노트북을 만들었습니다: ${r.notebook?.displayName || name}`);
    return select(window.HubPlugins?.views?.notebook ? { kind: 'notebook' } : { kind: 'apps', id: 'gemini-notebook' });
  }
  if (sub === 'add' || sub === '추가') {
    const id = parts[1], rest = txt.split(/\s+/).slice(2).join(' ').trim();
    if (!id || !rest) throw new Error('사용법: /nb add <노트북ID> <URL 또는 텍스트>');
    const isUrl = /^https?:\/\//i.test(rest);
    await nbFetch(`/api/notebooks/${encodeURIComponent(id)}/sources`, isUrl ? { kind: 'web', url: rest } : { kind: 'text', content: rest });
    return toast('노트북에 자료를 추가했습니다');
  }
  if (sub === 'gen' || sub === 'generate' || sub === '생성요청') {
    const id = parts[1], type = (parts[2] || '').toLowerCase(), inst = parts.slice(3).join(' ').trim();
    if (!id || !type) throw new Error('사용법: /nb gen <노트북ID> <audio|report|quiz|flashcards|slide-deck|mind-map|infographic|data-table|video> [지시]');
    await nbFetch(`/api/notebooks/${encodeURIComponent(id)}/generate`, { type, instructions: inst, options: { language: 'ko' } });
    return toast(`노트북에 ${type} 생성을 요청했습니다`);
  }
  if (sub === 'note' || sub === '노트') {
    const id = parts[1], content = parts.slice(2).join(' ').trim();
    if (!id || !content) throw new Error('사용법: /nb note <노트북ID> <노트 내용>');
    await nbFetch(`/api/notebooks/${encodeURIComponent(id)}/notes`, { content });
    return toast('노트북에 새 노트를 저장했습니다');
  }
  if (sub === 'ask' || sub === '질문') {
    const id = parts[1], q = parts.slice(2).join(' ').trim();
    if (!id || !q) throw new Error('사용법: /nb ask <노트북ID> <질문>');
    toast('노트북에 질문 중…', 3000);
    const r = await nbFetch(`/api/notebooks/${encodeURIComponent(id)}/ask`, { question: q });
    const ans = r.answer?.answer || r.answer?.text || r.answer?.raw || '응답 없음';
    openDrawer({ title: `노트북 답변 · ${q.slice(0, 30)}`, width: 520, bodyHTML: `<div style="white-space:pre-wrap;line-height:1.6;font-size:13.5px">${esc(ans)}</div>` });
    return;
  }
  throw new Error('사용법: /nb [create|add|gen|note|ask] ... (인자 없이 /nb 입력 시 노트북 열기)');
}

function openSlashNotice(text) {
  const drawer = openDrawer({
    title: '허브 공지 등록', width: 440, focus: true,
    bodyHTML: `<label>게시판 공지 <textarea data-slash-notice rows="4" maxlength="2000">${esc(text)}</textarea></label>`,
    footerHTML: '<button data-drw-close>취소</button><button class="primary" data-slash-save>등록</button>',
  });
  const button = $('[data-slash-save]', drawer);
  button.onclick = async () => {
    const value = $('[data-slash-notice]', drawer).value.trim();
    if (!value) return toast('공지 내용을 입력하세요.');
    button.disabled = true;
    try {
      await api('/api/notice', { method: 'POST', body: { text: value, boardOnly: true }, requireOk: true });
      drawer.close();
      toast('공지 게시판에 등록했습니다.');
    } catch (error) { toast(error.message, 5000, 'danger'); }
    finally { button.disabled = false; }
  };
}

function expandSnippetVars(template, ctx = {}) {
  const cwd = String(ctx.cwd || '');
  const folder = cwd ? cwd.split(/[\\/]/).filter(Boolean).pop() || cwd : '';
  const map = {
    date: new Date().toISOString().slice(0, 10),
    cwd,
    folder,
    agent: String(ctx.agent || ''),
    session: String(ctx.session || ''),
    ...(ctx.vars && typeof ctx.vars === 'object' ? ctx.vars : {}),
  };
  return String(template || '').replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (m, k) => (
    Object.prototype.hasOwnProperty.call(map, k) && map[k] !== '' ? String(map[k]) : m
  ));
}
if (typeof window !== 'undefined') window.expandSnippetVars = expandSnippetVars;

const SNIPPET_STARTERS = [
  { name: '코드리뷰', title: '버그·보안·회귀 점검', prompt: '[{{date}}] {{folder}} 변경 사항을 리뷰해 주세요.\n1) 버그·회귀 위험 2) 보안·데이터 유실 위험 3) 누락된 테스트 4) 간단한 요약' },
  { name: '테스트커밋', title: '검증 후 커밋·푸시', prompt: '{{folder}}의 수정 사항에 대해 구문 검사 및 관련 테스트를 실행해 통과 확인 후 커밋·푸시해 주세요.' },
  { name: '버그분석', title: '원인 분석 후 최소 수정', prompt: '{{folder}}에서 발생하는 오류의 근본 원인을 재현·분석하고 최소 범위로 수정한 뒤 테스트로 검증해 주세요.' },
];

async function openSlashSnippetsDrawer(prefillName = '', insert = null, prefillPrompt = '') {
  const drawer = openDrawer({
    title: '사용자 / 프롬프트 스니펫',
    width: 520,
    focus: true,
    bodyHTML: `<form data-sn-form style="display:flex;flex-direction:column;gap:8px;margin-bottom:12px">
      <div class="row" style="gap:8px">
        <input name="name" maxlength="40" placeholder="명령어 (예: 테스트커밋)" value="${esc(String(prefillName || '').replace(/^\/+/, ''))}" style="flex:1" required>
        <input name="title" maxlength="80" placeholder="짧은 설명 (선택)" style="flex:1">
      </div>
      <textarea name="prompt" rows="3" maxlength="8000" placeholder="불러올 프롬프트 내용을 입력하세요" required>${esc(prefillPrompt.slice(0, 8000))}</textarea>
      <div class="ums" style="margin:0">변수 지원: <code>{{date}}</code> <code>{{cwd}}</code> <code>{{folder}}</code> <code>{{agent}}</code> <code>{{session}}</code></div>
      <div class="row" style="gap:6px;flex-wrap:wrap;justify-content:space-between">
        <div class="row" style="gap:4px;flex-wrap:wrap">
          ${SNIPPET_STARTERS.map((st, idx) => `<button type="button" class="ghost btn-sm" data-sn-starter="${idx}">${esc(st.name)}</button>`).join('')}
        </div>
        <button type="submit" class="primary btn-sm">스니펫 저장</button>
      </div>
    </form>
    <div data-sn-list style="display:flex;flex-direction:column;gap:6px"><div class="empty">불러오는 중…</div></div>`,
  });
  const form = $('[data-sn-form]', drawer);
  const listEl = $('[data-sn-list]', drawer);
  const currentCtx = () => {
    const t = typeof state !== 'undefined' && state?.sel?.kind === 'term'
      ? (state.terms || []).find((x) => String(x.id) === String(state.sel.id))
      : null;
    return {
      cwd: t?.cwd || '',
      agent: t?.agent || '',
      session: t ? (typeof termLabel === 'function' ? termLabel(t) : t.title || t.id) : '',
    };
  };
  let current = [];
  const renderList = (snippets = []) => {
    current = snippets;
    if (!drawer.isConnected) return;
    if (!snippets.length) {
      listEl.innerHTML = '<div class="empty">저장된 스니펫이 없습니다. 위에서 자주 쓰는 프롬프트를 등록해 보세요.</div>';
      return;
    }
    listEl.innerHTML = snippets.map((s) => `<div class="rcard" style="padding:8px 10px;display:flex;align-items:flex-start;justify-content:space-between;gap:8px">
      <div style="min-width:0;flex:1">
        <div><b>/${esc(s.name)}</b>${s.title ? ` <span class="ums">${esc(s.title)}</span>` : ''}</div>
        <div class="ums" style="margin:2px 0 0;white-space:pre-wrap;overflow-wrap:anywhere">${esc(s.prompt.slice(0, 180))}${s.prompt.length > 180 ? '…' : ''}</div>
      </div>
      ${insert ? `<button type="button" class="btn-sm" data-sn-insert="${esc(s.name)}">입력창에 넣기</button>` : ''}
      <button type="button" class="danger ghost icon-btn btn-sm" data-sn-del="${esc(s.name)}" aria-label="삭제">${ICO.trash}</button>
    </div>`).join('');
  };
  const reload = async () => {
    const r = await api('/api/slash-snippets').catch(() => ({ snippets: [] }));
    renderList(r.snippets || []);
  };
  await reload();
  form.onclick = (e) => {
    const btn = e.target.closest('[data-sn-starter]');
    if (!btn) return;
    const st = SNIPPET_STARTERS[Number(btn.dataset.snStarter)];
    if (!st) return;
    form.elements.name.value = st.name;
    form.elements.title.value = st.title;
    form.elements.prompt.value = st.prompt;
    form.elements.prompt.focus();
  };
  form.onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    try {
      const r = await api('/api/slash-snippets', {
        method: 'POST',
        body: { name: fd.get('name'), title: fd.get('title'), prompt: fd.get('prompt') },
        requireOk: true,
      });
      form.reset();
      renderList(r.snippets || []);
      toast('프롬프트 스니펫을 저장했습니다.');
    } catch (err) { toast(err.message, 5000, 'danger'); }
  };
  listEl.onclick = async (e) => {
    const name = e.target.closest('[data-sn-insert]')?.dataset.snInsert;
    const entry = name && current.find(item => item.name === name);
    if (entry && insert) {
      drawer.close();
      insert(expandSnippetVars(entry.prompt, currentCtx()));
      return;
    }
    const del = e.target.closest('[data-sn-del]')?.dataset.snDel;
    if (!del) return;
    try {
      const r = await api('/api/slash-snippets', { method: 'POST', body: { action: 'delete', name: del }, requireOk: true });
      renderList(r.snippets || []);
      toast('스니펫을 삭제했습니다.');
    } catch (err) { toast(err.message, 5000, 'danger'); }
  };
}
