// Requests plugin UI: write a bug / connection problem / feature request as text, see the list, hand one to an agent.
'use strict';
const REQ_TYPES = { bug: '🐞 버그', connection: '🔌 연결', feature: '✨ 기능 요청', other: '📝 기타' };
const REQ_STATUS = { open: '대기', doing: '진행 중', done: '완료', blocked: '막힘', dropped: '취소' };
let reqFilter = 'active';
async function viewRequests() {
  const gen = viewGen;
  setBar('<h2>📝 요청함</h2><span class="sp"></span>'
    + `<select id="rqFilter" class="btn-sm">${[['active', '처리할 것'], ['done', '완료'], ['all', '전체']].map(([k, l]) => `<option value="${k}"${k === reqFilter ? ' selected' : ''}>${l}</option>`).join('')}</select>`);
  const v = $('#view');
  v.innerHTML = '<div class="empty" style="padding:20px">불러오는 중…</div>';
  const q = reqFilter === 'active' ? '?status=open,doing,blocked' : reqFilter === 'done' ? '?status=done,dropped' : '';
  const r = await api(`/api/plugins/requests${q}`).catch((e) => ({ error: e.message }));
  if (gen !== viewGen) return;
  if (r.error) { v.innerHTML = `<div class="err" style="padding:16px">${esc(r.error)}</div>`; return; }
  const g = r.github;
  const ghLine = g ? `<div class="empty" style="padding:0;font-size:12px">GitHub 이슈 연동: <a href="https://github.com/${esc(g.repo)}/issues" target="_blank" rel="noopener">${esc(g.repo)}</a>${g.label ? ` (라벨 ${esc(g.label)})` : ''} · ${g.error ? `<span class="err">${esc(g.error)}</span>` : `마지막 확인 ${g.lastPoll ? esc(new Date(g.lastPoll).toLocaleString()) : '-'}`} <button class="btn-sm" id="rqSync">지금 확인</button></div>` : '';
  const day = (s) => new Date(s).toLocaleString();
  const item = (x) => `<div class="rcard" data-rq="${esc(x.id)}">
      <div class="crow"><span class="badge">${esc(x.id)}</span> <span class="badge">${REQ_TYPES[x.type] || esc(x.type)}</span> <span class="badge">${esc(REQ_STATUS[x.status] || x.status)}${x.owner && x.status === 'doing' ? ` · ${esc(x.owner)}` : ''}</span> <b class="ct">${esc(x.title)}</b></div>
      <div class="empty" style="padding:0;font-size:12px">${esc(day(x.createdAt))} · ${esc(x.source || '')}${x.gh ? ` · <a href="${esc(x.gh.url)}" target="_blank" rel="noopener">이슈 #${esc(String(x.gh.number))}</a>${x.gh.error ? ` <span class="err">${esc(x.gh.error)}</span>` : ''}` : ''}</div>
      <details><summary>내용${x.notes?.length ? ` · 기록 ${x.notes.length}` : ''}</summary>
        <pre style="white-space:pre-wrap;margin:6px 0">${esc(x.text)}</pre>
        ${(x.notes || []).map((n) => `<div class="empty" style="padding:0;font-size:12px">${esc(day(n.at))} · ${esc(n.by)}${n.status ? ` [${esc(REQ_STATUS[n.status] || n.status)}]` : ''}${n.text ? `: ${esc(n.text)}` : ''}</div>`).join('')}
      </details>
      <div class="row" style="margin-top:6px;gap:6px;flex-wrap:wrap">
        ${['done', 'dropped'].includes(x.status) ? '<button class="btn-sm" data-act="open">다시 열기</button>'
          : `${r.main ? '<button class="btn-sm primary" data-act="dispatch">에이전트에게 맡기기</button>' : ''}
             <button class="btn-sm" data-act="copy">프롬프트 복사</button>
             <button class="btn-sm" data-act="note">메모</button>
             <button class="btn-sm" data-act="done">완료</button>
             <button class="btn-sm" data-act="dropped">취소</button>`}
      </div></div>`;
  v.innerHTML = `<div class="rwrap">
    <div class="rcard"><b>새 요청</b>
      <div class="empty" style="padding:0">오류·연결 문제·기능 요청을 글로만 남깁니다. 나중에 에이전트가 이 글을 받아 처리하고 결과를 기록합니다.</div>
      ${ghLine}
      <div class="row" style="margin-top:6px;gap:6px"><select id="rqType">${Object.entries(REQ_TYPES).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>
        <input id="rqTitle" placeholder="제목 (비우면 첫 줄)" style="flex:1"></div>
      <textarea id="rqText" rows="5" style="width:100%;margin-top:6px" placeholder="무엇이 안 되는지 / 무엇을 원하는지. 재현 방법, 에러 문구, 관련 경로를 적으면 에이전트가 더 잘 처리합니다."></textarea>
      <div class="row" style="justify-content:flex-end"><button class="btn-sm primary" id="rqAdd">등록</button></div>
    </div>
    ${r.items.map(item).join('') || '<div class="empty" style="padding:16px">요청이 없습니다</div>'}
  </div>`;
  const post = (p, b) => api(p, { method: 'POST', body: b }).catch((e) => ({ error: e.message }));
  $('#rqFilter').onchange = (e) => { reqFilter = e.target.value; viewRequests(); };
  if ($('#rqSync')) $('#rqSync').onclick = async () => {
    const x = await post('/api/plugins/requests/sync', {});
    toast(x.error || (x.changed?.length ? `GitHub: ${[...new Set(x.changed)].join(', ')}` : 'GitHub: 새 이슈 없음'), 4000);
    viewRequests();
  };
  $('#rqAdd').onclick = async () => {
    const text = $('#rqText').value.trim();
    if (!text) return toast('내용을 적어 주세요', 3000);
    const x = await post('/api/plugins/requests/add', { type: $('#rqType').value, title: $('#rqTitle').value, text, source: 'web' });
    toast(x.error || `${x.item.id} 등록했습니다`, 4000);
    if (!x.error) viewRequests();
  };
  v.onclick = async (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const id = b.closest('[data-rq]').dataset.rq, act = b.dataset.act;
    if (act === 'copy') {
      const p = await api(`/api/plugins/requests/prompt/${id}`).catch((er) => ({ error: er.message }));
      if (p.error) return toast(p.error, 5000);
      try { await navigator.clipboard.writeText(p.prompt); toast('프롬프트를 복사했습니다', 3000); } catch { prompt('복사해서 쓰세요', p.prompt); }
      return;
    }
    if (act === 'dispatch') {
      const to = prompt('맡길 터미널 (예: t:12). 비우면 새 Claude 세션을 엽니다. codex로 새로 열려면 "codex"', '');
      if (to === null) return;
      const body = /^t:\d+$/.test(to.trim()) ? { id, to: to.trim() } : { id, agent: to.trim() === 'codex' ? 'codex' : 'claude' };
      b.disabled = true; toast('세션을 준비하는 중… (최대 30초)', 6000);
      const x = await post('/api/plugins/requests/dispatch', body);
      toast(x.error || (x.sent ? `${id} → ${x.target} 에 보냈습니다` : `${x.target} 이 확인 창을 띄워 보내지 못했습니다`), 6000);
      return viewRequests();
    }
    let note;
    if (act === 'note' || act === 'done' || act === 'dropped') {
      note = prompt(act === 'note' ? '메모' : '결과·사유 (선택)', '');
      if (note === null) return;
      if (act === 'note' && !note.trim()) return;
    }
    const x = await post('/api/plugins/requests/update', { id, status: act === 'note' ? undefined : act, note: note || undefined, by: 'web' });
    toast(x.error || '처리했습니다', 3000);
    viewRequests();
  };
}
HubPlugins.register({
  id: 'requests',
  nav: () => (state.requestsInbox ? [{ key: 'requests', icon: '📝', label: state.requestsInbox.open ? `요청함 ${state.requestsInbox.open}` : '요청함' }] : []),
  views: { requests: () => viewRequests() },
  open(param) { if (param !== 'requests') return false; select({ kind: 'requests' }); return true; },
});
