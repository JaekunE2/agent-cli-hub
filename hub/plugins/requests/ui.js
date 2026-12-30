// Requests plugin UI: write a bug / connection problem / feature request as text, see the list, hand one to an agent.
'use strict';
const REQ_TYPES = { bug: '🐞 버그', connection: '🔌 연결', feature: '✨ 기능 요청', other: '📝 기타' };
const REQ_STATUS = { open: '대기', doing: '진행 중', done: '완료', blocked: '막힘', dropped: '취소' };
let reqFilter='active',rqBusy=false,rqDraft={type:'bug',title:'',text:''};
async function viewRequests() {
  const gen = viewGen;
  setBar('<h2>요청함</h2>');
  const filters=`<select id="rqFilter" aria-label="처리 상태" class="btn-sm">${[['active', '처리할 것'], ['done', '완료'], ['all', '전체']].map(([k, l]) => `<option value="${k}"${k === reqFilter ? ' selected' : ''}>${l}</option>`).join('')}</select>`;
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
  v.innerHTML=`<div class="rwrap rq-list">
    <form class="rcard" id="rqForm">
      <strong>새 요청</strong>
      <div class="rq-fields"><label>분류<select id="rqType">${Object.entries(REQ_TYPES).map(([k,l])=>`<option value="${k}">${l}</option>`).join('')}</select></label>
        <label>제목 (선택)<input id="rqTitle" maxlength="140" placeholder="비워 두면 내용의 첫 줄을 사용합니다."></label>
      </div>
      <label>내용 (필수)<textarea required rows="5" id="rqText" placeholder="예: 새 대화를 연 뒤 입력해도 전송되지 않습니다."></textarea></label>
      <div class="ops-toolbar"><output id="rqResult" role="status"></output><button class="primary" id="rqAdd">등록</button></div>
    </form>
    <div class="ops-toolbar"><strong>요청 목록 · ${r.items.length}</strong>${filters}</div>
    ${ghLine}
    ${r.items.map(item).join('')||'<div class="empty">요청이 없습니다</div>'}
  </div>`;
  $('#rqFilter').onchange = (e) => { reqFilter = e.target.value; viewRequests(); };
  if (window.HUB_RELAY_NATIVE) {
    v.onclick = null;
    v.querySelectorAll('#rqForm, #rqSync, [data-act]').forEach(el=>el.remove());
    return;
  }
  const form=$('#rqForm',v), title=$('#rqTitle',v), text=$('#rqText',v), type=$('#rqType',v), result=$('#rqResult',v);
  type.value=rqDraft.type;
  title.value=rqDraft.title;
  text.value=rqDraft.text;
  const max=r.maxText||20000;
  const summarize=()=>{
    if(rqDraft.receipt){
      const last=r.items.find(x=>x.id===rqDraft.receipt.id)||rqDraft.receipt;
      result.textContent=`접수 ${last.id} · ${REQ_STATUS[last.status]||last.status}`;
    }else result.textContent=`${text.value.length} / ${max}`;
    $('#rqAdd',v).disabled=rqBusy||text.value.length>max;
  };
  form.oninput=()=>{
    rqDraft={type:type.value,title:title.value,text:text.value};
    summarize();
  };
  summarize();
  const post = (p, b) => api(p, { method: 'POST', body: b }).catch((e) => ({ error: e.message }));
  if ($('#rqSync')) $('#rqSync').onclick = async () => {
    const x = await post('/api/plugins/requests/sync', {});
    toast(x.error || (x.changed?.length ? `GitHub: ${[...new Set(x.changed)].join(', ')}` : 'GitHub: 새 이슈 없음'), 4000);
    if(gen===viewGen)viewRequests();
  };
  form.onsubmit=async e=>{
    e.preventDefault();
    if(rqBusy||!text.value.trim()||text.value.length>max){
      if(!text.value.trim()){result.textContent='내용을 적어 주세요';text.focus();}
      return;
    }
    const draft=rqDraft;
    rqBusy=true;
    summarize();
    result.textContent='등록 중…';
    const x=await post('/api/plugins/requests/add',{type:type.value,title:title.value,text:text.value.trim(),source:'web'});
    rqBusy=false;
    if(x?.item){
      if(draft===rqDraft)rqDraft={type:draft.type,title:'',text:'',receipt:x.item};
      else rqDraft.receipt=x.item;
      if(reqFilter==='done')reqFilter='active';
    }
    if(state.sel.kind!=='requests')return;
    if(!form.isConnected||x?.item)return viewRequests();
    summarize();
    result.textContent=x?.error||'등록 여부를 확인하지 못했습니다. 목록을 확인하세요.';
  };
  v.onclick = async (e) => {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const id = b.closest('[data-rq]').dataset.rq, act = b.dataset.act;
    if (act === 'copy') {
      const p = await api(`/api/plugins/requests/prompt/${id}`).catch((er) => ({ error: er.message }));
      if (p.error) return toast(p.error, 5000);
      try { await navigator.clipboard.writeText(p.prompt); toast('프롬프트를 복사했습니다', 3000); } catch { await promptHubInput({ title:'복사해서 쓰세요', value:p.prompt, copyOnly:true }); }
      return;
    }
    if (act === 'dispatch') {
      const to = await promptHubInput({title:'맡길 터미널 (예: t:12). 비우면 새 Claude 세션을 엽니다. codex로 새로 열려면 "codex"'});
      if (to === null) return;
      const body = /^t:\d+$/.test(to.trim()) ? { id, to: to.trim() } : { id, agent: to.trim() === 'codex' ? 'codex' : 'claude' };
      b.disabled = true; toast('세션을 준비하는 중… (최대 30초)', 6000);
      const x = await post('/api/plugins/requests/dispatch', body);
      toast(x.error || (x.sent ? `${id} → ${x.target} 에 보냈습니다` : `${x.target} 이 확인 창을 띄워 보내지 못했습니다`), 6000);
      if(gen===viewGen)viewRequests();
      return;
    }
    let note;
    if (act === 'note' || act === 'done' || act === 'dropped') {
      note = await promptHubInput({title:act === 'note' ? '메모' : '결과·사유 (선택)'});
      if (note === null) return;
      if (act === 'note' && !note.trim()) return;
    }
    const x = await post('/api/plugins/requests/update', { id, status: act === 'note' ? undefined : act, note: note || undefined, by: 'web' });
    toast(x.error || '처리했습니다', 3000);
    if(gen===viewGen)viewRequests();
  };
}
HubPlugins.register({
  id: 'requests',
  nav: () => (state.requestsInbox ? [{ key: 'requests', icon: '📝', label: state.requestsInbox.open ? `요청함 ${state.requestsInbox.open}` : '요청함' }] : []),
  views: { requests: () => viewRequests() },
  open(param) { if (param !== 'requests') return false; select({ kind: 'requests' }); return true; },
});
