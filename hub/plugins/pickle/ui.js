// Pickle plugin UI: write web tasks for the Pickle phone agent, follow its replies, give it the secret address.
'use strict';
const PK_STATUS = { open: '대기', doing: '진행 중', done: '완료', blocked: '확인 필요', dropped: '취소' };
const PK_FROM = { me: '나', pickle: '피클' };
let pkFilter = 'active';
(() => {
  const st = document.createElement('style');
  st.textContent = '.pk-msg{border-left:3px solid var(--line);padding:4px 10px;margin:6px 0}.pk-msg.pk-me{border-color:var(--accent)}.pk-msg.pk-pickle{border-color:var(--ok,#1a7f37)}';
  document.head.appendChild(st);
})();
const PK_GUIDE_INTRO = '아래 주소는 관제에 적어 둔 내 작업 요청함이야. 1시간마다 이 주소를 열어서 처리할 작업이 있으면 맡아서 해 줘. 시작하면 doing, 끝나면 결과와 출처를 적고 done, 내 확인이 필요하면 blocked 로 답장해 줘. 결제·송금·계정 삭제처럼 되돌리기 어려운 일은 하지 말고 blocked 로 물어봐.';

async function viewPickle() {
  const gen = viewGen;
  setBar('<h2>🥒 피클</h2><span class="sp"></span>'
    + `<select id="pkFilter" class="btn-sm">${[['active', '처리할 것'], ['done', '끝난 것'], ['all', '전체']].map(([k, l]) => `<option value="${k}"${k === pkFilter ? ' selected' : ''}>${l}</option>`).join('')}</select>`);
  const v = $('#view');
  v.innerHTML = '<div class="empty" style="padding:20px">불러오는 중…</div>';
  const r = await api('/api/plugins/pickle').catch((e) => ({ error: e.message }));
  if (gen !== viewGen) return;
  if (r.error) { v.innerHTML = `<div class="err" style="padding:16px">${esc(r.error)}</div>`; return; }
  const day = (s) => (s ? new Date(s).toLocaleString() : '-');
  const items = r.items.filter((x) => pkFilter === 'all' || (pkFilter === 'done' ? ['done', 'dropped'].includes(x.status) : !['done', 'dropped'].includes(x.status)));
  const addr = r.address || r.local;
  const visit = r.visits?.last ? `피클 마지막 확인 ${esc(day(r.visits.last))}` : '피클이 아직 주소를 열어 보지 않았습니다';
  const msg = (m) => `<div class="pk-msg pk-${esc(m.from)}"><div class="empty" style="padding:0;font-size:12px">${esc(PK_FROM[m.from] || m.from)} · ${esc(day(m.at))}${m.status ? ` · ${esc(PK_STATUS[m.status] || m.status)}` : ''}</div>${m.text ? `<div style="white-space:pre-wrap">${esc(m.text)}</div>` : ''}</div>`;
  const card = (x) => `<div class="rcard" data-pk="${esc(x.id)}">
      <div class="crow"><span class="badge">${esc(x.id)}</span> <span class="badge">${esc(PK_STATUS[x.status] || x.status)}</span> <b class="ct">${esc(x.title)}</b></div>
      <div class="empty" style="padding:0;font-size:12px">${esc(day(x.createdAt))} · ${esc(x.by || '')}</div>
      <div class="pk-msg pk-me"><div style="white-space:pre-wrap">${esc(x.text)}</div></div>
      ${(x.messages || []).filter((m) => m.text || m.status).map(msg).join('')}
      <div class="row" style="margin-top:6px;gap:6px;flex-wrap:wrap">
        <input data-pk-say placeholder="피클에게 덧붙일 말 (보내면 다시 처리할 목록에 올라갑니다)" style="flex:1;min-width:200px">
        <button class="btn-sm" data-act="say">보내기</button>
        ${['done', 'dropped'].includes(x.status) ? '<button class="btn-sm" data-act="open">다시 열기</button>'
          : '<button class="btn-sm" data-act="done">완료</button><button class="btn-sm" data-act="dropped">취소</button>'}
      </div></div>`;
  v.innerHTML = `<div class="rwrap">
    <div class="rcard"><b>피클에게 맡길 일</b>
      <div class="empty" style="padding:0">검색·조사·회원가입·웹 양식 작성처럼 웹에서 할 일을 적어 두면, 피클이 정해진 주기로 확인해 처리하고 결과를 여기에 남깁니다.</div>
      <input id="pkTitle" placeholder="제목 (비우면 첫 줄)" style="width:100%;margin-top:6px">
      <textarea id="pkText" rows="4" style="width:100%;margin-top:6px" placeholder="무엇을 해 주면 되는지, 기준(기간·가격·지역), 결과를 어떤 형태로 받을지"></textarea>
      <div class="row" style="justify-content:flex-end"><button class="btn-sm primary" id="pkAdd">맡기기</button></div>
    </div>
    <details class="rcard"><summary><b>피클 연결</b> · ${visit}${r.listening ? '' : ` · <span class="err">수신 꺼짐${r.listenError ? `: ${esc(r.listenError)}` : ''}</span>`}</summary>
      <div class="empty" style="padding:0;font-size:12px">피클 앱에 아래 안내와 주소를 한 번 보내 두세요. 주소를 아는 사람은 작업 목록을 읽고 답장할 수 있으니 다른 곳에 공유하지 마세요.${r.publicUrl ? '' : ' 바깥 주소가 아직 설정되지 않아 이 PC 안에서만 열립니다 (config pickle.publicUrl).'}</div>
      <pre id="pkGuide" style="white-space:pre-wrap;margin:6px 0">${esc(r.loginUser
        ? `${PK_GUIDE_INTRO}\n로그인 주소: ${r.loginUrl}\n아이디: ${r.loginUser} (비밀번호는 따로 알려 줄게)\n(로그인 대신 이 주소를 바로 열어도 돼: ${addr}/ · MCP: ${addr}/mcp)`
        : `${PK_GUIDE_INTRO}\n${addr}/\n(MCP를 쓸 수 있으면: ${addr}/mcp)`)}</pre>
      <div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn-sm primary" id="pkCopy">안내문 복사</button><button class="btn-sm" id="pkOpen">주소 열어 보기</button><button class="btn-sm" id="pkRotate">주소 바꾸기</button></div>
      <div class="empty" style="padding:0;margin-top:10px;font-size:12px"><b>로그인 계정</b> · ${r.loginUser ? `아이디 ${esc(r.loginUser)} · 로그인 주소 ${esc(r.loginUrl)}` : '아직 없음 (비밀 주소로만 열립니다)'}</div>
      <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:4px"><input id="pkUser" placeholder="아이디" value="${esc(r.loginUser || '')}" autocomplete="off" style="width:140px">
        <input id="pkPass" type="password" placeholder="새 비밀번호 (10자 이상)" autocomplete="new-password" style="width:200px"><button class="btn-sm" id="pkSetLogin">${r.loginUser ? '비밀번호 바꾸기' : '계정 만들기'}</button></div>
    </details>
    ${items.map(card).join('') || '<div class="empty" style="padding:16px">작업이 없습니다</div>'}
  </div>`;
  const post = (p, b) => api(p, { method: 'POST', body: b }).catch((e) => ({ error: e.message }));
  $('#pkFilter').onchange = (e) => { pkFilter = e.target.value; viewPickle(); };
  $('#pkAdd').onclick = async () => {
    const text = $('#pkText').value.trim();
    if (!text) return toast('맡길 일을 적어 주세요', 3000);
    const x = await post('/api/plugins/pickle/add', { text, title: $('#pkTitle').value, by: 'web' });
    toast(x.error || `${x.item.id} 맡겼습니다. 피클이 다음에 확인할 때 가져갑니다`, 4000);
    if (!x.error) viewPickle();
  };
  $('#pkCopy').onclick = () => navigator.clipboard.writeText($('#pkGuide').textContent).then(() => toast('복사했습니다', 2000), () => toast('복사하지 못했습니다', 3000));
  $('#pkOpen').onclick = () => window.open(`${addr}/`, '_blank', 'noopener');
  $('#pkSetLogin').onclick = async () => {
    const x = await post('/api/plugins/pickle/login', { user: $('#pkUser').value.trim(), password: $('#pkPass').value });
    toast(x.error || '로그인 계정을 저장했습니다. 이전 로그인은 모두 끊겼습니다', 4000);
    if (!x.error) viewPickle();
  };
  $('#pkRotate').onclick = async () => {
    if (!confirm('주소를 바꾸면 피클에게 알려 둔 예전 주소는 더 이상 열리지 않습니다. 바꿀까요?')) return;
    const x = await post('/api/plugins/pickle/rotate', {});
    toast(x.error || '새 주소를 만들었습니다. 안내문을 다시 복사해 피클에게 보내 주세요', 5000);
    viewPickle();
  };
  v.onclick = async (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const box = b.closest('[data-pk]'); const id = box.dataset.pk; const act = b.dataset.act;
    let x;
    if (act === 'say') {
      const text = box.querySelector('[data-pk-say]').value.trim();
      if (!text) return;
      x = await post('/api/plugins/pickle/say', { id, text });
    } else x = await post('/api/plugins/pickle/status', { id, status: act });
    toast(x.error || '처리했습니다', 3000);
    viewPickle();
  };
}
HubPlugins.register({
  id: 'pickle',
  nav: () => (state.pickleInbox ? [{ key: 'pickle', icon: '🥒', label: state.pickleInbox.doing ? `피클 ${state.pickleInbox.doing}` : '피클' }] : []),
  views: { pickle: () => viewPickle() },
  open(param) { if (param !== 'pickle') return false; select({ kind: 'pickle' }); return true; },
});
