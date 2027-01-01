// ---------- Custom Session Groups Helpers ----------
const SGRP_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#64748b'];
let isSideDragging = false;
let pendingSideRender = false;
let sideDragPayload = null;
let sideSortEntries = new Map();
let sideSortPending = false;
let groupBranches = state.termGroupByProject;
try { state.showProjectTerms = localStorage.getItem('ach-show-proj-terms') === '1'; } catch {}
try { groupBranches = (localStorage.getItem('ach-side-branches') ?? (groupBranches ? '1' : '0')) === '1'; } catch {}

function getSessionGroupsData() {
  const sg = state.sessionGroups;
  return {
    groups: Array.isArray(sg?.groups) ? sg.groups : [],
    assignments: sg?.assignments && typeof sg.assignments === 'object' ? sg.assignments : {},
    groupOrders: sg?.groupOrders && typeof sg.groupOrders === 'object' ? sg.groupOrders : {},
  };
}

function sideBranchPath(branch, records) {
  if (!branch?.parentSessionId) return [];
  if (branch.ancestorSessionIds?.length) return branch.ancestorSessionIds.map(id => ({
    id, title: id === branch.rootSessionId ? branch.rootTitle : id === branch.parentSessionId ? branch.parentTitle : '',
  }));
  const parents = new Map();
  while (branch?.parentSessionId && !parents.has(branch.parentSessionId)) {
    parents.set(branch.parentSessionId, { id: branch.parentSessionId, title: branch.parentTitle });
    branch = records.get(branch.parentSessionId)?.branch;
  }
  return [...parents.values()].reverse();
}

function sortEntriesForBucket(entries, bucketKey, sgData, recentMap) {
  const order = sgData.groupOrders?.[bucketKey];
  if (!Array.isArray(order) || !order.length) return entries;
  const idxMap = new Map(order.map((k, i) => [k, i]));
  const rankOf = (entry) => {
    let best = Infinity;
    for (const k of sessionKeysForEntry(entry)) {
      const idx = idxMap.get(k);
      if (idx !== undefined && idx < best) best = idx;
    }
    return best;
  };
  return [...entries].sort((a, b) => {
    const ra = rankOf(a);
    const rb = rankOf(b);
    if (ra !== rb) return ra - rb;
    return compareSideEntries(a, b, recentMap);
  });
}

function sessionKeysForEntry(entry) {
  if (!entry) return [];
  if (entry.kind === 'term') {
    const t = entry.item;
    return [t?.sessionId ? `sid:${t.sessionId}` : '', t?.id != null ? `term:${t.id}` : ''].filter(Boolean);
  }
  if (entry.kind === 'recent') {
    return entry.item?.sessionId ? [`sid:${entry.item.sessionId}`] : [];
  }
  if (entry.kind === 'console') {
    const cs = sessionOfConsole(entry.item);
    return cs?.sessionId ? [`sid:${cs.sessionId}`] : [];
  }
  return [];
}

function sessionKeysForSidebarKey(dataKey) {
  const k = String(dataKey || '');
  if (k.startsWith('term:')) {
    const tid = k.slice(5);
    const t = (state.terms || []).find((x) => String(x.id) === tid);
    return [t?.sessionId ? `sid:${t.sessionId}` : '', `term:${tid}`].filter(Boolean);
  }
  if (k.startsWith('recent:')) {
    const sid = k.slice(7);
    const lt = (state.terms || []).find((x) => x.sessionId === sid);
    return [`sid:${sid}`, lt ? `term:${lt.id}` : ''].filter(Boolean);
  }
  return [];
}

function groupOfSessionKeys(keys, sg = getSessionGroupsData()) {
  for (const k of keys) {
    const gid = sg.assignments[k];
    if (gid) {
      const grp = sg.groups.find((g) => g.id === gid);
      if (grp) return grp;
    }
  }
  return null;
}

async function mutateSessionGroups(body, repaint = true) {
  const r = await api('/api/session-groups', { method: 'POST', body, requireOk: true });
  if (r.sessionGroups) {
    state.sessionGroups = r.sessionGroups;
    const side = $('#side');
    if (side) side._lastSig = null;
  }
  if (repaint) renderSide();
  if (repaint && ['move-session', 'assign'].includes(body.action)) {
    const target = body.bucket || body.groupId || '_ungrouped';
    const block = $(`.side-history .sgrp-block[data-sgrp-id="${CSS.escape(target)}"]`);
    if (block) {
      const moved = [...block.querySelectorAll('.srow[data-srow-pkey]')].find(row => body.keys.includes(row.dataset.srowPkey));
      (moved || $('.sgrp-hd, .sgrp-lbl', block))?.classList.add('session-move-arrived');
    }
  }
  return r;
}

function groupMuteAction(id){
  const group=getSessionGroupsData().groups.find(g=>g.id===id);
  if(!group || !state.features?.manualUnread)return null;
  const muted=!group.muteCompletion;
  return {label:muted?'완료 알림 끄기':'완료 알림 켜기',icon:ICO.bell,onClick:async()=>{
    try{
      await mutateSessionGroups({action:'mute-completion',id,muted});
      toast(muted?'완료 팝업을 껐습니다. 미확인 표시와 승인 요청은 유지됩니다.':'완료 알림을 켰습니다.');
    }catch(error){toast(error.message,4000,'danger');}
  }};
}

async function setSessionGroupHidden(id, hidden) {
  const group = getSessionGroupsData().groups.find(g => g.id === id);
  if (!group) return false;
  try {
    await mutateSessionGroups({ action: 'toggle-hidden', id, hidden });
    toast(hidden ? `“${group.name}” 그룹을 숨겼습니다` : `“${group.name}” 그룹을 다시 표시합니다`);
    return true;
  } catch (error) {
    toast(error.message, 4000, 'danger');
    return false;
  }
}

function applySideOrder(bucket, order) {
  const rank = new Map(order.map((key, index) => [key, index]));
  const selector = `.side-history .srow[data-srow-bucket="${CSS.escape(bucket)}"][data-srow-pkey]`;
  const runs = [];
  for (const row of document.querySelectorAll(`#side ${selector}`)) {
    const run = runs.at(-1);
    if (run?.at(-1).nextElementSibling === row) run.push(row);
    else runs.push([row]);
  }
  for (const rows of runs) {
    const parent = rows[0].parentElement;
    const anchor = rows.at(-1).nextSibling;
    rows.sort((a, b) => (rank.get(a.dataset.srowPkey) ?? Infinity) - (rank.get(b.dataset.srowPkey) ?? Infinity));
    for (const row of rows) {
      if (parent.moveBefore) parent.moveBefore(row, anchor);
      else parent.insertBefore(row, anchor);
    }
  }
}

async function sortSidebarByActivity() {
  if (sideSortPending || isSideDragging || !sideSortEntries.size) return;
  const recentMap = new Map((state.recent || []).map(r => [r.sessionId, r]));
  const orders = [...sideSortEntries].map(([bucket, entries]) => [bucket, [...new Set(
    [...entries].sort((a, b) => entryActivityTs(b, recentMap) - entryActivityTs(a, recentMap))
      .map(entry => sessionKeysForEntry(entry)[0]).filter(Boolean),
  )]]);
  sideSortPending = true;
  try {
    for (const [bucket, order] of orders) {
      if (!order.length) continue;
      await mutateSessionGroups({ action: 'move-session', keys: [order[0]], bucket, order }, false);
      const saved = getSessionGroupsData().groupOrders[bucket] || order;
      applySideOrder(bucket, saved);
      if (bucket === '_ungrouped') applySideOrder('_project', saved);
    }
    toast('최근 활동순으로 정렬했습니다.');
  } catch (error) {
    toast(error.message, 4000, 'danger');
  } finally {
    const side = $('#side');
    if (side) side._sidebarHTML = null;
    sideSortPending = false;
    if ($('#side [data-branch-family]')) renderSide();
  }
}

function openNewSessionInGroup(groupId) {
  const sg = getSessionGroupsData();
  const group = sg.groups.find((g) => g.id === groupId);
  if (!group) return;
  const belongs = (kind) => (item) => item.cwd && groupOfSessionKeys(sessionKeysForEntry({ kind, item }), sg)?.id === groupId;
  const member = state.terms.find(belongs('term')) || state.recent.find(belongs('recent'));
  return openNewTermDrawer(member?.cwd || currentViewCwd(), async (t) => {
    try {
      const keys = [`term:${t.id}`];
      if (t.sessionId && !t.existing) keys.push(`sid:${t.sessionId}`);
      await mutateSessionGroups({ action: 'assign', keys, groupId });
      const foldKey = `sgrp:${groupId}`;
      if (sideFolded().has(foldKey)) toggleSideFold(foldKey);
    } catch (error) { toast(error.message, 5000, 'danger'); }
    return select({ kind: 'term', id: t.id });
  }, null, group.name, null, groupId);
}

async function openGroupWiki(id, parent = document.body) {
  const group = getSessionGroupsData().groups.find(g => g.id === id);
  if (!group) return toast('그룹을 찾을 수 없습니다');
  let ui;
  try { ui = await import(`${hubRelayPrefix}/group-wiki.js`); }
  catch {
    // A running older Hub can serve the refreshed sidebar before it knows the new editor routes.
    const d = openDrawer({title:group.name + ' · 그룹 위키', parent, focus:true,
      bodyHTML:`<div class="ums" role="status">불러오는 중…</div>
        <select aria-label="문서 목록" hidden></select><article class="md group-note-preview"></article>`});
    const select = $('select',d), article = $('article',d), status = $('[role=status]',d);
    try {
      const {pages} = await api('/api/session-groups/wiki?id='+encodeURIComponent(id),
        {requireOk:true,signal:AbortSignal.timeout(15000)});
      if(!pages?.length) throw new Error('위키를 열 수 없습니다. 허브 서버를 업데이트한 후 다시 열어 주세요.');
      status.textContent = '읽기 전용 · 새 편집기를 불러오지 못했습니다. 허브 서버 업데이트 후 새로고침하세요.';
      select.replaceChildren(...pages.map((p,i)=>new Option(p.title,i)));
      select.hidden=false;
      select.onchange=()=>{
        const p=pages[select.value];
        if(p.format==='html') article.textContent=p.body;
        else article.innerHTML=md(p.body);
      };
      select.onchange();
    } catch(error) { status.textContent=error.message; }
    return;
  }
  ui.showWiki(group,parent);
}

function sessionGroupDialog(action, name = '') {
  const deleting = action === '삭제';
  const title = '세션 그룹 ' + action;
  const dialog = document.createElement('dialog');
  dialog.className = 'pj-dialog';
  dialog.setAttribute('aria-label', title);
  dialog.innerHTML = `<form method="dialog">
    <div class="dlg-head"><h3>${title}</h3></div>
    ${deleting ? `<p>“${esc(name)}” 그룹을 삭제할까요? 위키 문서도 모두 삭제됩니다. 세션은 미분류로 이동합니다.</p>` :
      `<label>그룹 이름<input name="groupName" maxlength="60" required autofocus value="${esc(name)}"></label>`}
    <div class="dlg-foot">
      <button type="button" class="ghost" ${deleting ? 'autofocus' : ''}>취소</button>
      <button type="submit" value="apply" class="${deleting ? 'danger' : 'primary'}">${action}</button>
    </div></form>`;
  const input = dialog.querySelector('input');
  dialog.querySelector('.ghost').onclick = () => dialog.close();
  return new Promise(resolve => {
    dialog.onclose = () => {
      dialog.remove();
      resolve(dialog.returnValue === 'apply' ? input?.value.trim() ?? true : null);
    };
    document.body.append(dialog);
    dialog.showModal();
    input?.select();
  });
}

function openSessionGroupAssignMenu(anchorBtn, dataKey) {
  const keys = sessionKeysForSidebarKey(dataKey);
  if (!keys.length) return;
  const sg = getSessionGroupsData();
  const curGrp = groupOfSessionKeys(keys, sg);
  const items = [];
  for (const g of sg.groups) {
    const isCur = curGrp?.id === g.id;
    items.push({
      label: isCur ? `✓ ${g.name}` : g.name,
      icon: `<span class="sgrp-dot" style="background:${esc(g.color)}"></span>`,
      onClick: async () => {
        try {
          await mutateSessionGroups({ action: 'assign', keys, groupId: isCur ? '' : g.id });
          toast(isCur ? '세션을 그룹에서 해제했습니다' : `“${g.name}” 그룹으로 이동했습니다`);
        } catch (er) { toast(er.message, 4000, 'danger'); }
      },
    });
  }
  if (curGrp) {
    items.push({
      label: '그룹 해제 (미분류)',
      icon: ICO.close,
      onClick: async () => {
        try {
          await mutateSessionGroups({ action: 'assign', keys, groupId: '' });
          toast('세션을 미분류로 이동했습니다');
        } catch (er) { toast(er.message, 4000, 'danger'); }
      },
    });
  }
  if (items.length) items.push({ divider: true });
  items.push({
    label: '새 그룹 만들고 이동…',
    icon: ICO.plus,
    onClick: async () => {
      const name = await sessionGroupDialog('만들기');
      if (!name || !name.trim()) return;
      try {
        const r = await mutateSessionGroups({ action: 'create', name: name.trim(), keys });
        toast(`“${r.group.name}” 그룹을 만들고 세션을 이동했습니다`);
      } catch (er) { toast(er.message, 4000, 'danger'); }
    },
  });
  items.push({
    label: '세션 그룹 관리…',
    icon: ICO.settings,
    onClick: () => openSessionGroupModal(),
  });
  openMoreMenu(anchorBtn, items);
}

function readSideStaleDaysGlobal() {
  try {
    const raw = localStorage.getItem('ach-side-stale-days');
    if (raw === null || raw === '') return 14;
    const n = Number(raw);
    return Number.isFinite(n) && n >= 0 ? n : 14;
  } catch { return 14; }
}
function readSideStaleGroupDaysMap() {
  try {
    const raw = JSON.parse(localStorage.getItem('ach-side-stale-group-days') || '{}');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  } catch { return {}; }
}
function setSideStaleGroupDays(groupId, rawValue) {
  const map = readSideStaleGroupDaysMap();
  if (rawValue === '' || rawValue == null) delete map[groupId];
  else {
    const n = Number(rawValue);
    if (Number.isFinite(n) && n >= 0) map[groupId] = n;
  }
  try { localStorage.setItem('ach-side-stale-group-days', JSON.stringify(map)); } catch {}
  pushUiPrefs({ sideStaleGroupDays: map });
}

function openSessionGroupModal(focusGroupId = '') {
  const dlg = document.createElement('dialog');
  dlg.className = 'pj-dialog';
  dlg.style.width = 'min(540px, 94vw)';
  dlg.setAttribute('aria-label', '세션 그룹 관리');
  let pickedColor = SGRP_COLORS[getSessionGroupsData().groups.length % SGRP_COLORS.length];
  let expandedGroupId = focusGroupId || '';
  let hiddenOnly = false;

  const collectGeneralSessions = () => {
    const out = [];
    const seenSid = new Set();
    for (const t of sortTermsByState(state.terms || [])) {
      if (t.operator || isProjectSubSession(t)) continue;
      if (t.sessionId) seenSid.add(t.sessionId);
      out.push({
        keys: [t.sessionId ? `sid:${t.sessionId}` : '', `term:${t.id}`].filter(Boolean),
        label: termLabel(t),
        sub: [t.agent || 'shell', base(t.cwd)].filter(Boolean).join(' · '),
      });
    }
    for (const r of (state.recent || []).slice(0, 30)) {
      if (seenSid.has(r.sessionId) || isProjectSubRecent(r)) continue;
      out.push({
        keys: [`sid:${r.sessionId}`],
        label: sessionLabel(r),
        sub: [displayAgent(r), base(r.cwd), ago(r.mtime)].filter(Boolean).join(' · '),
      });
    }
    return out;
  };

  const paint = () => {
    const sg = getSessionGroupsData();
    const generalSessions = collectGeneralSessions();
    const countByGid = new Map();
    for (const s of generalSessions) { const gid = groupOfSessionKeys(s.keys, sg)?.id; if (gid) countByGid.set(gid, (countByGid.get(gid) || 0) + 1); }
    const staleMap = readSideStaleGroupDaysMap(), gDefDays = readSideStaleDaysGlobal();
    const hiddenCount = sg.groups.filter(g => g.hidden).length;
    if (!hiddenCount) hiddenOnly = false;
    const draft = $('#sgrpNewName', dlg)?.value || '';
    const colors = ['파랑','초록','주황','보라','분홍','회색'];
    const swatches = SGRP_COLORS.map((c, i) => `<button type="button" class="sgrp-swatch" data-sgrp-color="${c}" aria-pressed="${pickedColor === c}" title="${colors[i]}">
      <i style="background:${c}"></i>${colors[i]}<span aria-hidden="true">✓</span></button>`).join('');
    const listHtml = sg.groups.length
      ? sg.groups.filter(g => !hiddenOnly || g.hidden).map((g) => {
        const isExp = expandedGroupId === g.id;
        const cnt = countByGid.get(g.id) || 0;
        const membersHtml = isExp
          ? `<div class="sgrp-assign-list">${generalSessions.length
            ? generalSessions.map((s, idx) => {
              const cur = groupOfSessionKeys(s.keys, sg);
              const checked = cur?.id === g.id;
              return `<label class="sgrp-assign-row">
                <input type="checkbox" data-assign-idx="${idx}" data-assign-gid="${esc(g.id)}" ${checked ? 'checked' : ''}>
                <span class="sgrp-assign-main"><b>${esc(s.label)}</b><small>${esc(s.sub)}${cur && cur.id !== g.id ? ` · 현재: ${esc(cur.name)}` : ''}</small></span>
              </label>`;
            }).join('')
            : '<div class="ums">배치할 일반 세션이 없습니다.</div>'}</div>`
          : '';
        const gStale = Object.prototype.hasOwnProperty.call(staleMap, g.id) ? String(staleMap[g.id]) : '';
        return `<div class="sgrp-mgr-card">
          <div class="sgrp-mgr-row">
            <span class="sgrp-dot" style="background:${esc(g.color)}"></span>
            <b class="sgrp-mgr-name">${esc(g.name)}</b>
            <span class="badge">${cnt}개</span>
            ${g.hidden ? '<span class="badge warn">숨김</span>' : ''}
            <div class="row" style="gap:4px;margin-left:auto;flex-wrap:wrap">
              <select class="btn-sm" data-mgr-stale="${esc(g.id)}" aria-label="${esc(g.name)} 장기 미사용 기준" title="이 그룹의 장기 미사용 기준">
                <option value=""${gStale === '' ? ' selected' : ''}>기본 (${gDefDays === 0 ? '끔' : gDefDays + '일'})</option>
                <option value="7"${gStale === '7' ? ' selected' : ''}>7일</option>
                <option value="14"${gStale === '14' ? ' selected' : ''}>14일</option>
                <option value="30"${gStale === '30' ? ' selected' : ''}>30일</option>
                <option value="0"${gStale === '0' ? ' selected' : ''}>사용 안 함</option>
              </select>
              ${state.features?.manualUnread?`<button type="button" class="btn-sm" data-mgr-mute="${esc(g.id)}">${g.muteCompletion?'완료 알림 켜기':'완료 알림 끄기'}</button>`:''}
              <button type="button" class="btn-sm" data-mgr-note="${esc(g.id)}">그룹 위키</button>
              <button type="button" class="btn-sm${g.hidden ? ' primary' : ''}" data-mgr-hide="${esc(g.id)}">${g.hidden ? '보이기' : '숨기기'}</button>
              <button type="button" class="btn-sm${isExp ? ' primary' : ''}" data-mgr-members="${esc(g.id)}">세션 배치</button>
              <button type="button" class="btn-sm" data-mgr-rename="${esc(g.id)}">이름 변경</button>
              <button type="button" class="btn-sm danger" data-mgr-del="${esc(g.id)}">삭제</button>
            </div>
          </div>
          ${membersHtml}
        </div>`;
      }).join('')
      : '<div class="empty" style="padding:18px;text-align:center">아직 만든 세션 그룹이 없습니다. 위에서 그룹을 추가해 일반 세션을 묶어 관리해 보세요.</div>';

    dlg.innerHTML = `<div style="display:flex;flex-direction:column;gap:12px">
      <div class="dlg-head">
        <h3 style="margin:0">일반 세션 그룹 관리</h3>
        ${hiddenCount ? `<button type="button" class="btn-sm" data-only-hidden aria-pressed="${hiddenOnly}">${hiddenOnly ? '전체 보기' : '숨김'} ${hiddenCount}</button>` : ''}
        <button type="button" class="ghost icon-btn btn-sm" data-sgrp-close aria-label="닫기">${ICO.close}</button>
      </div>
      <form id="sgrpCreateForm" style="display:flex;flex-direction:column;gap:8px;padding:12px;border:1px solid var(--line);border-radius:var(--radius-md);background:var(--bg)">
        <div style="display:flex;gap:6px">
          <input id="sgrpNewName" class="btn-sm" style="flex:1;min-width:0" aria-label="새 그룹 이름" value="${esc(draft)}" maxlength="60" placeholder="새 그룹 이름 (예: 운영·모니터링, 실험, 리서치)">
          <button type="submit" class="primary btn-sm">${ICO.plus} 그룹 추가</button>
        </div>
        <div style="display:flex;align-items:center;gap:6px;font-size:12px;color:var(--muted)">
          <span>색상</span>
          <div class="sgrp-swatches">${swatches}</div>
        </div>
      </form>
      <div class="sgrp-mgr-list">${listHtml}</div>
    </div>`;

    $('[data-sgrp-close]', dlg).onclick = () => dlg.close();
    $('[data-only-hidden]', dlg)?.addEventListener('click', () => {
      hiddenOnly = !hiddenOnly;
      paint();
      $('[data-only-hidden]', dlg)?.focus();
    });
    dlg.querySelectorAll('[data-sgrp-color]').forEach((b) => {
      b.onclick = () => {
        pickedColor = b.dataset.sgrpColor;
        for (const btn of dlg.querySelectorAll('[data-sgrp-color]')) btn.setAttribute('aria-pressed', String(btn === b));
      };
    });
    $('#sgrpCreateForm', dlg).onsubmit = async (ev) => {
      ev.preventDefault();
      const name = $('#sgrpNewName', dlg).value.trim();
      if (!name) return toast('그룹 이름을 입력하세요');
      try {
        const r = await mutateSessionGroups({ action: 'create', name, color: pickedColor });
        $('#sgrpNewName', dlg).value = '';
        hiddenOnly = false;
        expandedGroupId = r.group.id;
        pickedColor = SGRP_COLORS[getSessionGroupsData().groups.length % SGRP_COLORS.length];
        toast(`“${r.group.name}” 그룹을 추가했습니다`);
        paint();
      } catch (er) { toast(er.message, 4000, 'danger'); }
    };
    dlg.querySelectorAll('[data-mgr-stale]').forEach((sel) => {
      sel.onchange = () => {
        const id = sel.dataset.mgrStale;
        setSideStaleGroupDays(id, sel.value);
        renderSide();
        toast(sel.value === '' ? '그룹 장기 미사용 기준을 기본값으로 되돌렸습니다.'
          : sel.value === '0' ? '이 그룹은 장기 미사용으로 이동하지 않습니다.'
          : `이 그룹의 장기 미사용 기준을 ${sel.value}일로 설정했습니다.`);
      };
    });
    dlg.querySelectorAll('[data-mgr-mute]').forEach(b=>b.onclick=async()=>{
      const id=b.dataset.mgrMute;
      b.disabled=true;
      await groupMuteAction(id)?.onClick();
      paint();
      dlg.querySelector('[data-mgr-mute="'+CSS.escape(id)+'"]')?.focus();
    });
    dlg.querySelectorAll('[data-mgr-hide]').forEach((b) => {
      b.onclick = async () => {
        const id = b.dataset.mgrHide;
        const g = getSessionGroupsData().groups.find((x) => x.id === id);
        if (!g) return;
        if (await setSessionGroupHidden(id, !g.hidden)) {
          paint();
          (dlg.querySelector('[data-mgr-hide="' + CSS.escape(id) + '"]') || $('[data-only-hidden]', dlg) || $('#sgrpNewName',dlg))?.focus();
        }
      };
    });
    dlg.querySelectorAll('[data-mgr-note]').forEach(b => {
      b.onclick = () => openGroupWiki(b.dataset.mgrNote, dlg);
    });
    dlg.querySelectorAll('[data-mgr-members]').forEach((b) => {
      b.onclick = () => {
        const id = b.dataset.mgrMembers;
        expandedGroupId = expandedGroupId === id ? '' : id;
        paint();
      };
    });
    dlg.querySelectorAll('[data-mgr-rename]').forEach((b) => {
      b.onclick = async () => {
        const id = b.dataset.mgrRename;
        const g = getSessionGroupsData().groups.find((x) => x.id === id);
        if (!g) return;
        const next = await sessionGroupDialog('이름 변경', g.name);
        if (!next || !next.trim() || next.trim() === g.name) return;
        try {
          await mutateSessionGroups({ action: 'rename', id, name: next.trim() });
          toast('그룹 이름을 변경했습니다');
          paint();
        } catch (er) { toast(er.message, 4000, 'danger'); }
      };
    });
    dlg.querySelectorAll('[data-mgr-del]').forEach((b) => {
      b.onclick = async () => {
        const id = b.dataset.mgrDel;
        const g = getSessionGroupsData().groups.find((x) => x.id === id);
        if (!g || !await sessionGroupDialog('삭제', g.name)) return;
        try {
          await mutateSessionGroups({ action: 'delete', id });
          if (expandedGroupId === id) expandedGroupId = '';
          toast('그룹을 삭제했습니다');
          paint();
        } catch (er) { toast(er.message, 4000, 'danger'); }
      };
    });
    dlg.querySelectorAll('[data-assign-idx]').forEach((chk) => {
      chk.onchange = async () => {
        const item = generalSessions[Number(chk.dataset.assignIdx)];
        const gid = chk.dataset.assignGid;
        if (!item) return;
        try {
          await mutateSessionGroups({ action: 'assign', keys: item.keys, groupId: chk.checked ? gid : '' });
          paint();
        } catch (er) {
          toast(er.message, 4000, 'danger');
          paint();
        }
      };
    });
  };

  document.body.append(dlg);
  dlg.onclose = () => dlg.remove();
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
  paint();
  dlg.showModal();
  $('#sgrpNewName', dlg)?.focus();
}

// ---------- Sidebar Navigation Tree ----------
const SIDE_ORDER_ICO = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4v16M3 16l4 4 4-4"/><path d="M14 6h7M14 12h5M14 18h3"/></svg>';
function resolvedFavs() {
  const favs = state.favs || new Set();
  const rawKeys = [...favs];
  // Group keys that resolve to the same live sessionId so duplicate terminals (or exited term + sid)
  // never appear twice in the Favorites section. Prefer a live non-exited terminal.
  const bestTermBySid = new Map();
  const keysBySid = new Map();
  for (const fk of rawKeys) {
    if (fk.startsWith('term:')) {
      const t = (state.terms || []).find((x) => String(x.id) === fk.slice(5));
      if (!t?.agent) continue;
      if (t.sessionId) {
        (keysBySid.get(t.sessionId) || keysBySid.set(t.sessionId, []).get(t.sessionId)).push(fk);
        const cur = bestTermBySid.get(t.sessionId);
        if (!cur || (cur.exited !== null && t.exited === null)) bestTermBySid.set(t.sessionId, t);
      }
    } else if (fk.startsWith('sid:')) {
      const sid = fk.slice(4);
      (keysBySid.get(sid) || keysBySid.set(sid, []).get(sid)).push(fk);
      const liveT = (state.terms || []).find((x) => x.agent && x.sessionId === sid && x.exited === null);
      if (liveT) {
        const cur = bestTermBySid.get(sid);
        if (!cur || (cur.exited !== null && liveT.exited === null)) bestTermBySid.set(sid, liveT);
      }
    }
  }

  const out = [];
  const seen = new Set();
  const seenSid = new Set();
  for (const fk of rawKeys) {
    if (fk.startsWith('proj:')) {
      const p = (state.projects || []).find((x) => x.id === fk.slice(5));
      if (!p) continue;
      const uid = `proj:${p.id}`;
      if (seen.has(uid)) continue;
      seen.add(uid);
      out.push({ key: fk, allKeys: [fk], kind: 'proj', item: p });
    } else if (fk.startsWith('term:')) {
      const t = (state.terms || []).find((x) => String(x.id) === fk.slice(5));
      if (!t?.agent) continue;
      if (t.sessionId) {
        if (seenSid.has(t.sessionId)) continue;
        const best = bestTermBySid.get(t.sessionId) || t;
        seenSid.add(t.sessionId);
        seen.add(`term:${best.id}`);
        out.push({ key: `term:${best.id}`, allKeys: keysBySid.get(t.sessionId) || [fk], kind: 'term', item: best });
      } else {
        const uid = `term:${t.id}`;
        if (seen.has(uid)) continue;
        seen.add(uid);
        out.push({ key: fk, allKeys: [fk], kind: 'term', item: t });
      }
    } else if (fk.startsWith('sid:')) {
      const sid = fk.slice(4);
      if (seenSid.has(sid)) continue;
      seenSid.add(sid);
      const best = bestTermBySid.get(sid);
      if (best) {
        const uid = `term:${best.id}`;
        if (seen.has(uid)) continue;
        seen.add(uid);
        out.push({ key: fk, allKeys: keysBySid.get(sid) || [fk], kind: 'term', item: best });
      } else {
        const uid = `sid:${sid}`;
        if (seen.has(uid)) continue;
        seen.add(uid);
        out.push({ key: fk, allKeys: keysBySid.get(sid) || [fk], kind: 'sid', sid, item: recentSession(sid) || null });
      }
    }
  }
  return orderFavorites(out);
}

function sideLiveStateTag(st, dormant = false) {
  if (st === 'checking') return '<span class="srow-tag srow-status">확인 중</span>';
  if (st === 'stopped') return '<span class="srow-tag srow-status stopped">중단</span>';
  if (st === 'failed') return '<span class="srow-tag srow-status failed">실패</span>';
  if (st === 'busy') return '<span class="srow-tag srow-status busy">실행 중</span>';
  if (st === 'approval') return '<span class="srow-tag srow-status approval">입력 대기</span>';
  if (st === 'exited') return '<span class="srow-tag">종료됨</span>';
  if (dormant) return '<span class="srow-tag srow-status dormant" title="1시간 이상 입력·출력 활동 없음">유휴</span>';
  return '<span class="srow-tag srow-status waiting">대기</span>';
}

function structuredSideState(id) {
  const status = state.structuredStates?.[id];
  return status === 'waiting' ? 'approval' : status ? 'busy' : '';
}

function localModelLabel(entry) {
  return entry?.agent === 'local' && entry.accountId ? `<span class="srow-model" title="${esc(entry.accountId)}">${esc(entry.accountId)}</span>` : '';
}

const ACK_ATTENTION_KEY = 'ach.ackAttention.v1';
const attentionStore = 'ach.ackAttention.v2:' + hubRelayPrefix;
const attentionAckKey = item => `${item.kind || ''}:${item.id || ''}|${item.event || item.task || ''}|${item.at || ''}`;
function loadAckAttention(key) {
  try { return new Set(JSON.parse(localStorage.getItem(key) || '[]')); } catch { return new Set(); }
}
function saveAckAttention(key, set) {
  try { localStorage.setItem(key, JSON.stringify([...set].slice(-200))); } catch {}
}
const seenAlerts = loadAckAttention(attentionStore);
const pendingReads = new Set();
const nextAlertSync = new Map();
let syncingReads = false, retryReads, savingReads = false;
function rememberAlert(id) {
  if (seenAlerts.has(id) || typeof id!=='string' || !/^[0-9a-f]{64}$/.test(id)) return false;
  seenAlerts.add(id);
  if (seenAlerts.size > 200) {
    const oldest=seenAlerts.values().next().value;
    seenAlerts.delete(oldest);
    nextAlertSync.delete(oldest);
  }
  return true;
}
function saveAlertReads() {
  if (savingReads) return;
  savingReads=true;
  queueMicrotask(()=>{
    savingReads=false;
    const stored=loadAckAttention(attentionStore);
    saveAckAttention(attentionStore,new Set([...stored,...seenAlerts]));
    void sendAlertReads();
  });
}
function confirmAlertReads(ids) {
  for (const id of ids) {
    pendingReads.delete(id);
    if (seenAlerts.has(id)) nextAlertSync.set(id,Date.now()+30000);
  }
}
async function sendAlertReads() {
  if (!pendingReads.size || syncingReads || retryReads || navigator.onLine===false) return;
  syncingReads = true;
  const ids = [...pendingReads].slice(0,60);
  try {
    const result = await api('/api/attention/seen',{method:'POST',body:{ids},requireOk:true,signal:AbortSignal.timeout(10000)});
    if (!result.ok) throw new Error();
    confirmAlertReads(ids);
  } catch {
    if (pendingReads.size && navigator.onLine!==false) {
      retryReads=setTimeout(()=>{retryReads=null;void sendAlertReads();},10000);
    }
  } finally {
    syncingReads = false;
    if (pendingReads.size && !retryReads && navigator.onLine!==false) queueMicrotask(sendAlertReads);
  }
}
window.addEventListener('online',()=>{
  clearTimeout(retryReads);
  retryReads=null;
  void sendAlertReads();
});
function paintAlertReads() {
  if (!document.hidden) {
    window.HUB_OPS?.syncInboxBadge?.();
    queueHubPaint(true);
  }
}
window.addEventListener('hub:addons-updated',()=>{if (state.attention?.some(i=>i.kind==='chbook')) paintAlertReads()});
window.addEventListener('storage',event=>{
  if (event.key!==attentionStore || !event.newValue) return;
  let ids;
  try { ids=JSON.parse(event.newValue); } catch { return; }
  if (!Array.isArray(ids)) return;
  // Let the tab that wrote the receipt send it first. A later overview can recover it.
  const fresh=ids.slice(-200).filter(rememberAlert);
  for (const id of fresh) nextAlertSync.set(id,Date.now()+10000);
  if (fresh.length && state.attention?.some(row=>fresh.includes(row.ackId))) paintAlertReads();
});
window.receiveAlertReads = ({ids}) => {
  if (ids.filter(rememberAlert).length) saveAlertReads();
  confirmAlertReads(ids);
  if (!state.attention?.some(item=>ids.includes(item.ackId))) return;
  state.attention = state.attention.filter(item=>!ids.includes(item.ackId));
  paintAlertReads();
};
window.syncAlertReads = items => {
  if (!items.some(item=>item.ackId)) return;
  const old = loadAckAttention(ACK_ATTENTION_KEY);
  let migrated = false;
  for (const item of items) {
    if (!item.ackId) continue;
    if (old.delete(attentionAckKey(item))) {
      rememberAlert(item.ackId);
      migrated = true;
    }
    // An overview already in flight can still contain a confirmed notification.
    if (seenAlerts.has(item.ackId) && Date.now()>=(nextAlertSync.get(item.ackId)||0)) pendingReads.add(item.ackId);
  }
  if (migrated) {
    saveAlertReads();
    saveAckAttention(ACK_ATTENTION_KEY,old);
  }
  void sendAlertReads();
};
window.isAttentionAcked = item => item.ackId ? seenAlerts.has(item.ackId)
  : item.kind !== 'structured' && loadAckAttention(ACK_ATTENTION_KEY).has(attentionAckKey(item));
window.acknowledgeAttention = item => {
  if (!item || ['term','structured'].includes(item.kind)) return;
  if (!item.ackId) {
    const old = loadAckAttention(ACK_ATTENTION_KEY);
    saveAckAttention(ACK_ATTENTION_KEY,old.add(attentionAckKey(item)));
    return;
  }
  if (!rememberAlert(item.ackId)) return;
  pendingReads.add(item.ackId);
  saveAlertReads();
};

function sideAttentionReason(term) {
  if (term.exited !== null || term.startupHandling || term.startupBlock === 'hooks-running') return '';
  if (term.stallReason?.label && !['aborted', 'test_fail'].includes(term.stallReason.code)) {
    return term.stallReason.label;
  }
  if (term.responseKind === 'approval') return '승인 필요';
  if (term.responseKind === 'selection') return '선택 필요';
  if (term.startupBlock === 'login') return '로그인 필요';
  if (term.startupBlock === 'hooks-menu') return '훅 설정 확인 필요';
  if (term.startupBlock) return terminalStartupLabel(term);
  return term.needsInput ? '입력 필요' : '';
}

function attentionItems() {
  const replies = [], attention = [];
  for (const term of state.terms || []) {
    if (isEphemeralTerm(term) && !term.projectTask) continue;
    const hasQueueIssue = term.exited === null && ['not-sent', 'uncertain'].includes(term.queuedChatState);
    const reason = hasQueueIssue ? chatQueueLabels[term.queuedChatState] : sideAttentionReason(term);
    if (!reason) continue;
    const waited=!hasQueueIssue && term.attentionSince && Math.floor((Date.now()-term.attentionSince)/60000);
    const hours=Math.floor(waited/60), mins=waited%60;
    const duration=isEnUI() ? (hours?hours+'h ':'')+mins+'m waiting'
      : (hours?hours+'시간 ':'')+mins+'분 대기';
    replies.push({ queueTerm:hasQueueIssue ? term.id : undefined, ...window.HUB_OPS?.quickApproval?.(term,reason), key: `term:${term.id}`, title: termLabel(term), reason:waited>0?reason+' · '+duration:reason, tab: hasQueueIssue ? 'chat' : 'screen' });
  }
  for (const [key, record] of typeof chatSendRecovery === 'undefined' ? [] : chatSendRecovery) {
    if (!record.error || key === 'console:null') continue;
    const term = (state.terms || []).find(t => `term:${t.id}` === key);
    const recent = !key.includes(':') && recentSession(key);
    const consoleItem = (state.consoles || []).find(c => `console:${c.id}` === key);
    if (!term && !recent && !consoleItem) continue;
    attention.push({ key: recent ? `recent:${key}` : key,
      title: term ? termLabel(term) : recent ? sessionLabel(recent) : consoleLabel(consoleItem),
      reason: record.uncertain ? '전달 여부 확인 필요' : '전송 실패', tab: 'chat' });
  }
  for (const item of state.attention || []) {
    if (item.kind === 'structured') {
      replies.push({ ...item, key: `structured:${item.id}`, tab: 'chat' });
      continue;
    }
    if (window.isAttentionAcked(item) || (item.kind==='chbook' && !window.HUB_ADDONS?.isChbookConfigured?.())) continue;
    attention.push({ ...item, key: `${item.kind}:${item.id}`, tab: item.kind === 'recent' ? 'chat' : '',
      target: JSON.stringify({ ackId:item.ackId, kind: item.kind, id: item.id, at: item.at, task: item.task, version: item.version, event: item.event, plan:item.plan }) });
  }
  return { replies, attention };
}

let refreshAttentionDrawer;
function openAttentionDrawer() {
  if (refreshAttentionDrawer) return;
  const en = isEnUI();
  const drawer = openDrawer({ title: en ? 'Needs attention' : '확인 필요', width: 460, focus: true,
    onClose: () => { refreshAttentionDrawer = null; } });
  const body = $('.drw-body', drawer);
  const feedback = document.createElement('div');
  feedback.className = 'ums';
  feedback.setAttribute('role','status');
  const report = message => {
    if (!drawer.isConnected) return toast(message);
    feedback.textContent = message;
  };
  let html, items;
  function section(label, rows, icon) {
    if (!rows.length) return '';
    return `<section class="ssec side-attention" aria-label="${label}">
      <h3 class="ssec-title">${icon}${label} <span class="badge lim">${rows.length}</span></h3>
      <div class="side-attention-list">${rows.map(item => {
        const idx = items.push(item) - 1;
        const approve = item.quickApprovalId && item.tab === 'screen' && item.reason?.startsWith('승인 필요') && /^term:\d+$/.test(item.key);
        return `<div class="row"${approve ? ` data-approval-id="${esc(item.quickApprovalId)}"` : ''}><button type="button" class="ghost srow-main srow-open" data-attention-index="${idx}" data-side-attention="${esc(item.key)}">
          <span class="srow-t">${esc(item.title || item.key)}</span><span class="srow-tag attention-reason">${esc(item.reason || label)}${item.approvalNote ? '<br>'+esc(item.approvalNote) : ''}</span></button>
          ${approve ? `<button class="btn-sm primary" data-quick-approve="${item.key.slice(5)}" data-quick-key="enter"${item.pending ? ' disabled' : ''}>${en ? 'Approve' : '승인'}</button>
          <button class="btn-sm" data-quick-approve="${item.key.slice(5)}" data-quick-key="esc"${item.pending ? ' disabled' : ''}>${en ? 'Cancel' : '취소'}</button>` : ''}</div>`;
      }).join('')}</div></section>`;
  }
  refreshAttentionDrawer = (replies, reviews) => {
    items = [];
    const next = section(en ? 'Needs reply' : '내 응답 필요', replies, ICO.chat)
      + section(en ? 'Review' : '확인·검토', reviews, ICO.bell)
      || `<p role="status">${en ? 'Nothing needs attention.' : '확인할 항목이 없습니다.'}</p>`;
    if (html === next) return;
    const focus = body.contains(document.activeElement) && document.activeElement.closest('.row')?.querySelector('[data-side-attention]')?.dataset.sideAttention;
    body.innerHTML = html = next;
    body.append(feedback);
    if (focus) (body.querySelector(`[data-side-attention="${CSS.escape(focus)}"]`) || $('[data-drw-close]', drawer)).focus({preventScroll:true});
  };
  const { replies, attention } = attentionItems();
  refreshAttentionDrawer(replies, attention);
  body.onclick = async e => {
    const open = e.target.closest('[data-attention-index]');
    if (open) {
      const item = items[open.dataset.attentionIndex];
      drawer.close();
      return openAttentionItem(item);
    }
    const button = e.target.closest('[data-quick-approve]');
    if (!button || button.disabled) return;
    return window.HUB_OPS.replyQuick(button,report);
  };
}

let pendingAttention = new Set();
function syncAttentionShortcut(replies, reviews) {
  refreshAttentionDrawer?.(replies, reviews);
  const filter = $('#sideFilter');
  if (!filter) return;
  const items = [...replies, ...reviews];
  const count = items.length;
  const keys = new Set(items.map(i => JSON.stringify([i.key, i.event, i.task, i.reason])));
  const arrived = [...keys].some(key => !pendingAttention.has(key));
  pendingAttention = keys;
  const en = isEnUI();
  const label = en ? `Needs reply: ${replies.length}, review: ${reviews.length}`
    : `내 응답 필요 ${replies.length}건 · 확인 필요 ${reviews.length}건`;
  const short = (en ? 'Alerts ' : '알림 ') + (count > 99 ? '99+' : count);
  const reopen = $('#btnSideReopen');
  if (reopen) {
    if (count) {
      reopen.dataset.attentionCount = count > 9 ? '9+' : count;
      reopen.setAttribute('aria-description', label);
    } else {
      delete reopen.dataset.attentionCount;
      reopen.removeAttribute('aria-description');
    }
  }
  for (const anchor of [filter, $('#mBrandHome')]) {
    if (!anchor) continue;
    const mobile = anchor !== filter;
    const id = mobile ? 'mobileAttentionJump' : 'attentionJump';
    let jump = document.getElementById(id);
    if (!jump && count) {
      jump = document.createElement('button');
      jump.id = id;
      jump.className = 'attention-jump';
      jump.type = 'button';
      jump.setAttribute('aria-haspopup', 'dialog');
      jump.onclick = openAttentionDrawer;
      anchor.after(jump);
    }
    if (!jump) continue;
    if (!count && jump === document.activeElement) anchor.focus();
    jump.hidden = !count;
    if (mobile) jump.dataset.count = count > 9 ? '9+' : count;
    if (jump.textContent !== short) jump.textContent = short;
    jump.title = label;
    jump.setAttribute('aria-label', (en ? 'Alerts · ' : '알림 · ') + label + (en ? ' · Show list' : ' · 목록 보기'));
    if (arrived && jump.offsetWidth && viewMotionEnabled()) {
      const amount = hubVfx.level() === 'subtle' ? .4 : 1;
      jump.getAnimations().find(a => a.id === 'attention-arrival')?.cancel();
      jump.animate([[14,-4,.83],[-3,2,1.07],[1,-1,.98],[0,0,1]].map(([x,r,s]) => ({
        translate: x*amount+'px 0', rotate: r*amount+'deg', scale: 1+(s-1)*amount
      })), { duration:440, id:'attention-arrival', easing:'ease-out' });
    }
  }
}

function openAttentionItem({ key, tab, target, queueTerm }) {
  if (queueTerm != null) return openChatQueue(String(queueTerm));
  if (target) {
    const item = JSON.parse(target);
    window.acknowledgeAttention(item);
    return select(item, tab);
  }
  const split = key.indexOf(':');
  return select({ kind: key.slice(0, split), id: key.slice(split + 1) }, tab);
}

function sessionParentOf(entry) {
  const owner = entry.kind === 'term' && entry.item.windowParent;
  if (!owner) return null;
  return (state.terms || []).find(t => String(t.id) === owner.termId || (owner.sessionId && t.sessionId === owner.sessionId)) || owner;
}

function sessionGroupForEntry(entry, groups = getSessionGroupsData()) {
  const own = groupOfSessionKeys(sessionKeysForEntry(entry), groups);
  if (own || !entry.item?.windowParent) return own;
  const seen = new Set();
  for (let parent = sessionParentOf(entry); parent && !seen.has(parent);) {
    seen.add(parent);
    const group = groupOfSessionKeys(sessionKeysForEntry({kind:'term', item:{
      id:parent.id || parent.termId, sessionId:parent.sessionId
    }}), groups);
    if (group) return group;
    parent = sessionParentOf({kind:'term', item:parent});
  }
  return null;
}

function sessionVisibility(runs, groups, allowBranches = groupBranches) {
  const registered = new Map();
  const lineage = new Set();
  const entries = [...(state.recent || []), ...Object.values(state.recentByAgent || {}).flat(),
    ...(state.terms || []), ...(state.live || [])];
  for (const row of entries) {
    const b = row.branch;
    if (!allowBranches || !b?.parentSessionId) continue;
    for (const id of [b.parentSessionId,b.rootSessionId,...(b.ancestorSessionIds || [])]) if (id) lineage.add(id);
  }
  for (const t of state.terms || []) {
    if (!t.sessionId || !t.agent || runs.previousTerms.has(String(t.id))) continue;
    if (!registered.has(t.sessionId) || t.exited === null) registered.set(t.sessionId,t);
  }
  const related = r => allowBranches && (r.branch?.parentSessionId || lineage.has(r.sessionId));
  const parentOf = sessionParentOf;
  const assigned = entry => sessionGroupForEntry(entry, groups);
  const visibleTerm = t => !runs.previousTerms.has(String(t.id)) && !internalHubConversation(t)
    && !assigned({kind:'term',item:t})?.hidden && (!isEphemeralTerm(t) || (allowBranches && t.branch?.parentSessionId));
  const visible = r => {
    if (!r?.sessionId || internalHubConversation(r) || isEphemeralInternalText(r.firstPrompt || r.title)) return false;
    if (!r.branch?.parentSessionId && runs.previousSessions.has(r.sessionId)) return false;
    const term = registered.get(r.sessionId);
    if (term && !visibleTerm(term)) return false;
    if (!term && r.agent === 'agy' && !r.title && !r.firstPrompt) return false;
    if (r.auto && !related(r) && !term && !r.projectId && !projectOfSession(r.sessionId)) return false;
    if (assigned({kind:'recent',item:r})?.hidden) return false;
    if (/[/\\]hub-(?:project-plan|accept-cli|badge-probe|subagent-probe|app-export)-[\w-]+/i.test(r.cwd || '')) return false;
    return !isHubGeneratedWorktree(r.cwd) || (allowBranches && r.branch?.parentSessionId);
  };
  const general = r => related(r) || (!isProjectSubRecent(r) && !r.projectId && !registered.get(r.sessionId)?.projectTask);
  const records = agent => {
    const recent = state.recentByAgent?.[agent] || state.recent || [];
    const rows = new Map();
    for (const r of [...recent,...(state.activeApiChats || [])]) {
      if ((agent && (r.agent || 'claude') !== agent) || rows.has(r.sessionId)) continue;
      rows.set(r.sessionId,r);
    }
    return [...rows.values()].filter(visible);
  };
  return { records, general, visible, visibleTerm, related, parentOf, assigned };
}

// Recents share sidebar eligibility. Folding, pagination and the temporary Live
// filter do not hide saved conversations from the history view.
function visibleRecentSessions(agent = '') {
  const view = sessionVisibility(projectRunVisibility(state.projects,state.terms),getSessionGroupsData());
  return view.records(agent).filter(r => state.showProjectTerms || state.termGroupByProject || view.general(r))
    .sort((a,b)=>(b.lastUserAt || b.mtime || 0) - (a.lastUserAt || a.mtime || 0));
}

let staleGroups = [];

function openStaleCleanup() {
  const rows = [];
  const key = ({kind, item}) => kind === 'term' ? 't:' + item.id : 's:' + item.sessionId;
  const allowed = ({kind, item: t}) => !window.HUB_UX?.drafts?.has?.(t.sessionId, kind === 'term' ? t.id : '')
    && (kind === 'recent' || (!t.operator && !t.hibernation && (t.exited != null || canOfferDormantCleanup(t))));
  const body = staleGroups.map(g => `<section>
    <label class="row"><input type="checkbox" data-group><strong style="overflow-wrap:anywhere">${esc(g.label)}</strong></label>
    ${g.items.map(entry => {
      const term = entry.kind === 'term';
      const name = term ? termLabel(entry.item) : sessionLabel(entry.item);
      const action = !allowed(entry) ? '보호됨' : !term ? '보관' : entry.item.exited == null ? (entry.item.agent==='codex'&&entry.item.sessionId?'절전':'종료') : '목록 정리';
      return `<label class="row" style="min-height:40px;overflow-wrap:anywhere">
        <input type="checkbox" data-row="${rows.push(entry)-1}" ${allowed(entry) ? '' : 'disabled'}>
        <span>${esc(name)} · ${esc(key(entry))} · ${action}</span></label>`;
    }).join('')}</section>`).join('');
  let running = false;
  const d = openDrawer({title:'장기 미사용 세션', focus:true, beforeClose: () => !running,
    bodyHTML: '<p>재개 가능한 Codex 터미널은 절전하고 다른 유휴 터미널은 종료합니다. 저장된 대화는 보관합니다. 보관된 대화에서 복원할 수 있습니다.</p><label class="row"><input type="checkbox" data-all>전체 선택</label>' + body,
    footerHTML:'<button data-drw-close>취소</button><button class="danger" data-run disabled>선택 종료·보관</button>'});
  const run = $('[data-run]', d);
  const boxes = root => [...root.querySelectorAll('[data-row]:enabled')];
  const selected = () => boxes(d).filter(b => b.checked);
  const sync = () => {
    for (const b of d.querySelectorAll('[data-group],[data-all]')) {
      const list = boxes(b.closest('section') || d);
      b.disabled = !list.length;
      b.checked = !!list.length && list.every(x => x.checked);
      b.indeterminate = !b.checked && list.some(x => x.checked);
    }
    run.disabled = !selected().length;
    run.textContent = '선택 종료·보관 (' + selected().length + ')';
  };
  d.onchange = ({target}) => {
    if (!target.hasAttribute('data-row')) {
      for (const b of boxes(target.closest('section') || d)) b.checked = target.checked;
    }
    sync();
  };
  sync();
  run.onclick = async () => {
    const chosen = selected().map(b => rows[b.dataset.row]);
    if (!await confirmHubMessage(`선택한 ${chosen.length}개를 정리할까요? 유휴 터미널을 종료하면 저장하지 않은 작업이 사라질 수 있습니다.`)) return;
    running = true;
    d.querySelectorAll('button,input').forEach(b => b.disabled = true);
    let done = 0, skipped = 0, failed = 0, closedOnly = 0;
    const reasons=[];
    for (const entry of chosen) {
      run.textContent = `처리 중 ${done+skipped+failed+closedOnly+1}/${chosen.length}`;
      const current = staleGroups.flatMap(g => g.items).find(x => key(x) === key(entry));
      const t = entry.item;
      const skip=reason=>{skipped++;reasons.push([entry.kind==='term'?'t:'+t.id:t.title||'대화',reason])};
      if (!current || !allowed(current) || current.item.startedAt !== t.startedAt || current.item.exited !== t.exited) {
        skip('목록 또는 작업 상태 변경');
        continue;
      }
      let cleaned = false;
      try {
        if (entry.kind === 'term') {
          const sleep=t.exited==null&&t.agent==='codex'&&t.sessionId;
          if(sleep&&!canOfferHibernation(t)){skip(sleepUnavailable(t));continue}
          const r = await api(sleep?'/api/term/hibernate':'/api/term/cleanup', {method:'POST', body:{id:t.id, startedAt:t.startedAt, cleanup:t.exited == null ? 'dormant' : 'exited'}});
          if (r.skipped) { skip(r.error); continue; }
          if (!r.ok) { failed++; continue; }
          if(sleep){done++;continue}
          cleaned = true;
        }
        if (t.sessionId) await api('/api/session/archive', {method:'POST', requireOk:true, body:{action:'archive', id:t.sessionId}});
        done++;
      } catch {
        if (cleaned) closedOnly++;
        else failed++;
      }
    }
    running = false;
    d.close();
    await Promise.allSettled([refreshOverview(), refreshRecent(true)]);
    showCleanupSkipped(reasons);
    toast(`정리 완료 ${done}개 · 건너뜀 ${skipped}개 · 실패 ${failed}개${closedOnly ? ` · 터미널 정리 후 보관 실패 ${closedOnly}개` : ''}`, 5000, failed || closedOnly ? 'danger' : undefined);
  };
}

function setSessionStatusFilter(next) {
  state.sideStatusFilter = state.sideStatusFilter === next ? '' : next;
  try { localStorage.setItem('ach-side-status-filter', state.sideStatusFilter); } catch {}
  renderSide();
}

let markingCompletions=false;
async function markCompletedSessionsSeen() {
  if (markingCompletions || !state.unreadTerms.size) return;
  const items=state.terms.filter(t=>state.unreadTerms.has(String(t.id))).map(t=>({
    id:String(t.id),sessionId:t.sessionId||'',startedAt:t.startedAt,doneAt:Number(t.turnEndedAt||t.lastOutputAt||0)
  }));
  if (!items.length) return;
  const before=termReadVersion;
  markingCompletions=true;
  try {
    const send=async body=>{
      const result=await api('/api/term/seen',{method:'POST',requireOk:true,signal:AbortSignal.timeout(10000),body});
      if (!result.ok) throw new Error(result.error||'저장하지 못했습니다.');
      return result;
    };
    if (state.features?.completionBatch) {
      const result=await send({items});
      receiveTermSeen({items:result.items},before);
    } else {
      // Older servers apply all:true to completions that arrived after the click.
      for (const item of items) {
        await send({...item,at:item.doneAt});
        receiveTermSeen({items:[{...item,at:item.doneAt}]},before);
      }
    }
    renderSide();
    toast(`미확인 완료 ${items.length}건을 모두 확인 처리했습니다.`);
  } catch(e) { toast(e.message,4000,'danger'); }
  finally { markingCompletions=false; }
}

function sideRenderSig() {
  const terms = (state.terms || []).map(t => `${t.id}:${t.startedAt || 0}:${t.sessionId || ''}:${t.status}:${t.turnActive ? 1 : 0}:${t.turnEndedAt||0}:${t.lastInputAt||0}:${t.directOutcome||''}:${terminalProgress.status(t)||''}:${t.linkedTerm?.id||''}:${interruptedTerm(t)}:${t.stallReason?.label || ''}:${t.queuedChatState || ''}:${t.exited}:${t.needsInput ? 1 : 0}:${t.responseKind || ''}:${t.quickApprovalId || ''}:${t.startupBlock || ''}:${t.startupHandling ? 1 : 0}:${Math.floor((t.lastActivityAt || 0) / 60000)}:${t.customTitle || t.sessionName || t.title || ''}:${t.hibernation ? 1 : 0}:${t.directBusy ? 1 : 0}:${t.queuedChatCount || 0}:${t.calledByTermId || ''}`).join('|');
  const rows = list => list?.map(r => [r.sessionId, r.mtime, r.lastUserAt, r.title || r.firstPrompt?.slice(0,140),
    r.agent, r.status, r.cwd, r.accountId, r.projectId, r.branch?.parentSessionId]);
  const rec = JSON.stringify([rows(state.recent), rows(state.recentByAgent?.[state.recentAgent]),
    rows(state.activeApiChats), state.structuredStates]);
  const live = (state.live || []).map(l => `${l.sessionId}:${l.pid}:${l.status}`).join('|');
  const cons = (state.consoles || []).map(c => `${c.id}:${c.pids?.join(',')}:${c.managed ? 1 : 0}:${c.visible ? 1 : 0}:${c.claude?.length || 0}`).join('|');
  const unread = [...(state.unreadTerms || [])].join(',');
  const groups = getSessionGroupsData().groups.map(g => [g.id, g.name, g.hidden, g.color, g.hasNote]);
  const failed = typeof chatSendRecovery === 'undefined' || !chatSendRecovery.size ? [] :
    [...chatSendRecovery].filter(([,r])=>r.error).map(([key,r])=>[key,!!r.uncertain]);
  const listState = JSON.stringify([state.groupRevision,groups,failed,state.termGroupByProject,state.showProjectTerms,
    state.showDesktop,state.showHidden,state.features?.hibernation,state.directBusy,[...termPendingDone.keys()],
    state.sideStaleOpen,sideOrderMode(),[...(state.favs || [])],state.projects?.map(p=>[p.id,p.name,p.revision,p.archivedAt])]);
  let prefs = '';
  try {
    prefs = `${localStorage.getItem(favoriteOrderKey())}|${localStorage.getItem('hub.side.allFavs') || ''}|${localStorage.getItem('ach-sec-fold') || ''}|${localStorage.getItem('hub.side.appsFolded') || ''}|${localStorage.getItem('ach-dormant-hours') || ''}|${localStorage.getItem('ach-side-stale-days') || ''}`;
  } catch {}
  return `${state.sel?.kind}:${state.sel?.id}:${state.sideFilter || ''}:${state.sideStatusFilter || ''}:${state.recentAgent || ''}:${state.recentFilter || ''}:${groupBranches ? 1 : 0}:${state.gpu?.waiting?.length || 0}:${state.research?.length || 0}:${state.recentError || ''}:${Math.floor(Date.now() / 60000)}:${listState}:${unread}:${JSON.stringify((state.attention || []).filter(i=>!window.isAttentionAcked(i) && (i.kind!=='chbook'||window.HUB_ADDONS?.isChbookConfigured?.())).map(i=>[i.ackId,i.kind,i.id,i.event,i.task,i.reason,i.title]))}:${prefs}:${terms}:${rec}:${live}:${cons}`;
}
// Update the badge independently of list reconciliation and cached row signatures.
function paintSideLatency(side, renderMs = 0) {
  const sp = state.sidePerf || {}, head = side.querySelector('[data-side-sec="sess"] .ssec-title'), old = head?.querySelector('[data-side-slow]');
  if (!head || (!state.recentError && !(sp.apiMs >= 500) && renderMs < 50)) return old?.remove();
  const recent = (sp.recMs || 0) >= (sp.ovMs || 0), t = (recent ? sp.recTiming : sp.ovTiming) || {};
  const steps = recent ? [['스캔',t.discoverMs],['미리보기',t.previewMs]] : [['PTY',t.ptyMs],['집계',t.decorateMs]];
  const [stage,ms] = steps.sort((a,b)=>b[1]-a[1])[0];
  if (!old) head.insertAdjacentHTML('beforeend','<span class="srow-tag warn" data-side-slow></span>');
  const badge = old || head.lastElementChild, api = t.slowReason && ms ? `${stage} ${ms}ms` : `${recent ? '목록' : '상태'} ${sp.apiMs}ms`;
  badge.textContent = state.recentError ? '조회 오류' : sp.apiMs >= 500 ? api : `렌더 ${renderMs}ms`;
  badge.title = [state.recentError,t.slowReason,`API ${sp.apiMs || 0}ms`,`렌더 ${renderMs}ms`].filter(Boolean).join(' · ');
}
// Draft badges change independently of the row HTML and selection animation.
function syncSideDrafts(keys) {
  const side = $('#side');
  if (!side) return;
  if (document.hidden || !hubSidebarVisible()) {
    side._dirtyDrafts = pendingSidePaint = true;
    return;
  }
  side._dirtyDrafts = false;
  const selector = keys ? keys.map(key => '[data-side-draft="' + CSS.escape(key) + '"]').join(',') : '[data-side-draft]';
  for (const tags of side.querySelectorAll(selector)) {
    const badge = tags.querySelector('.srow-tag.draft');
    const present = window.HUB_UX?.drafts?.has(tags.dataset.sideDraft);
    if (!present) badge?.remove();
    else if (!badge) {
      const el = document.createElement('span');
      el.className = 'srow-tag draft';
      el.textContent = isEnUI() ? 'Draft' : '초안';
      tags.insertBefore(el, tags.querySelector('[data-session-age]'));
    }
  }
}
function renderSide(refreshLists = true, fillNav) {
  $('#bar [data-session-wiki]')?._syncGroup?.();
  if (isSideDragging) { pendingSideRender = true; return; }
  const side = $('#side');
  if (!side) return;
  if (state.sideStatusFilter === undefined) {
    try { state.sideStatusFilter = localStorage.getItem('ach-side-status-filter') || ''; } catch { state.sideStatusFilter = ''; }
  }
  if (side._dirtyDrafts) syncSideDrafts();
  const sig = sideRenderSig();
  if (side._sidebarHTML && side._lastSig === sig && !termDoneMotion.size && !(refreshLists && booted && state.sel.kind === 'home')) {
    if (booted && state.sel.kind === 'terms' && state.termsTab !== 'active') paintTermsBody();
    paintHubStatusBanner();
    return paintSideLatency(side);
  }
  side._lastSig = sig;
  return withTermSnapshot(() => renderSideRows(side, refreshLists, fillNav));
}
function seedSideMeta(root) {
  for (const el of root.querySelectorAll('.srow[data-key]')) { el._rowHTML = el.outerHTML; el._rowInner = el.innerHTML; }
  for (const el of root.querySelectorAll('.sgrp-block,.ssec-hd,.session-filters,.side-status-chips')) { el._blkHTML = el.outerHTML; el._blkInner = el.innerHTML; }
}
function syncElAttrs(live, next, keep = '') {
  for (const a of [...live.attributes]) if (!next.hasAttribute(a.name)) live.removeAttribute(a.name);
  for (const a of next.attributes) if (live.getAttribute(a.name) !== a.value) live.setAttribute(a.name, a.value);
  if (keep) for (const c of keep.split(' ')) if (c) live.classList.add(c);
}
function patchHtmlPreservingImgs(live, next, prevInner, nextInner, keep = '') {
  const pw = window.patchWidgetReadings;
  if (prevInner && pw && !live.querySelector('.srow-tag.draft') && pw(live, prevInner, nextInner)) { syncElAttrs(live, next, keep); return true; }
  const imgs = new Map([...live.querySelectorAll('img[src]')].map(img => [img.getAttribute('src'), img])), frag = document.createDocumentFragment();
  for (const node of [...next.childNodes]) frag.append(node);
  for (const img of frag.querySelectorAll('img[src]')) { const old = imgs.get(img.getAttribute('src')); if (old) img.replaceWith(old); }
  syncElAttrs(live, next, keep); live.replaceChildren(frag); return false;
}
function sideChildKey(el, i) {
  const d = el.dataset;
  if (d?.sideSec) return 'sec:' + d.sideSec;
  if (d?.sgrpId) return 'grp:' + d.sgrpId;
  if (d?.branchFamily) return 'br:' + d.branchFamily;
  if (d?.branchNode) return 'bn:' + d.branchNode;
  if (d?.key) return 'k:' + d.key;
  for (const a of ['data-more-history','data-open-archive','data-toggle-proj-terms','data-open-sgrp-mgr']) if (el.hasAttribute(a)) return a;
  if (el.matches?.('.ssec-hd,.session-filters,.side-status-chips,.side-history,.sgrp-hd,.sgrp-body')) return 'c:' + el.className.split(' ')[0];
  return 'i:' + el.tagName + ':' + i;
}
function patchSideDOM(side, html, sessionRowKey, fillNav) {
  const tpl = document.createElement('template'); tpl.innerHTML = html;
  const nextRoot = tpl.content, liveNav = side.querySelector('nav.snav'), nextNav = nextRoot.querySelector('nav.snav');
  if (!liveNav || !nextNav) { side.innerHTML = html; seedSideMeta(side); syncSideDrafts(); fillNav?.(); return; }
  const liveItems = new Map([...liveNav.querySelectorAll('.snav-item[data-key]')].map(el => [el.dataset.key, el]));
  for (const n of nextNav.querySelectorAll('.snav-item[data-key]')) {
    const l = liveItems.get(n.dataset.key); if (!l) continue;
    l.classList.toggle('sel', n.classList.contains('sel'));
    const lc = l.querySelector('.snav-count'), nc = n.querySelector('.snav-count');
    if (lc && nc) { if (lc.textContent !== nc.textContent) lc.textContent = nc.textContent; if (lc.title !== nc.title) { lc.title = nc.title; lc.setAttribute('aria-label', nc.getAttribute('aria-label') || ''); } }
    else if (nc) l.append(nc.cloneNode(true)); else if (lc) lc.remove();
  }
  const lf = liveNav.querySelector('[data-apps-fold]'), nf = nextNav.querySelector('[data-apps-fold]');
  if (lf && nf && lf.getAttribute('aria-expanded') !== nf.getAttribute('aria-expanded')) { lf.setAttribute('aria-expanded', nf.getAttribute('aria-expanded')); lf.innerHTML = nf.innerHTML; }
  const lch = liveNav.querySelector('[data-snav-chips]'), nch = nextNav.querySelector('[data-snav-chips]');
  if (lch && nch) lch.hidden = nch.hidden; if (lch && !lch.childElementCount) fillNav?.();
  let needDrafts = false;
  const reconcile = (parent, nextParent) => {
    const map = new Map(), kept = new Set();
    [...parent.children].forEach((el, i) => { if (el !== liveNav) map.set(sideChildKey(el, i), el); });
    let cur = parent === side ? liveNav.nextElementSibling : parent.firstElementChild;
    [...nextParent.children].forEach((n, i) => {
      if (n === nextNav) return;
      const l = map.get(sideChildKey(n, i));
      if (!l) { seedSideMeta(n); if (n.matches('.srow[data-key]')) { n._rowHTML = n.outerHTML; n._rowInner = n.innerHTML; needDrafts = true; } else if (n.matches('.sgrp-block,.ssec-hd,.session-filters,.side-status-chips')) { n._blkHTML = n.outerHTML; n._blkInner = n.innerHTML; } parent.insertBefore(n, cur); kept.add(n); return; }
      kept.add(l); if (l !== cur) parent.insertBefore(l, cur); cur = l.nextElementSibling;
      if (l.matches('.srow[data-key]')) { const no = n.outerHTML, ni = n.innerHTML; if (l._rowHTML === no) return; const keep = l.dataset.key === sessionRowKey ? ['sel','session-slide'].filter(c => l.classList.contains(c)).join(' ') : ''; if (!patchHtmlPreservingImgs(l, n, l._rowInner, ni, keep)) needDrafts = true; l._rowHTML = no; l._rowInner = ni; }
      else if (l.matches('.sgrp-block')) { const no = n.outerHTML; if (l._blkHTML !== no) { reconcile(l, n); l._blkHTML = no; } }
      else if (l.matches('.ssec-hd,.session-filters,.side-status-chips')) { const no = n.outerHTML, ni = n.innerHTML; if (l._blkHTML !== no) { patchHtmlPreservingImgs(l, n, l._blkInner, ni); l._blkHTML = no; l._blkInner = ni; } }
      else if (l.matches('.ssec,.side-history,.sgrp-body,.branch-tree-line')) { syncElAttrs(l, n); reconcile(l, n); }
      else if (l.outerHTML !== n.outerHTML) { l.replaceWith(n); cur = n.nextElementSibling; kept.add(n); }
    });
    for (const el of [...parent.children]) if (el !== liveNav && !kept.has(el)) el.remove();
  };
  reconcile(side, nextRoot); if (needDrafts) syncSideDrafts();
}
function renderSideRows(side, refreshLists, fillNav) {
  const renderStart = performance.now();
  staleGroups = [];
  const projectRuns = projectRunVisibility(state.projects, state.terms);
  const liveBySid = new Map((state.live || []).filter((x) => x.sessionId).map((x) => [x.sessionId, x]));
  const focusedNav = side.contains(document.activeElement) && document.activeElement.closest('.snav-item')?.dataset.key;
  const filterFocus = document.activeElement?.closest('#side [data-session-agent], #side [data-session-menu], #side [data-rfilt], #side [data-sfilt]');
  const focusedBranchFold = document.activeElement?.closest('[data-branch-family] [data-sec-fold]')?.dataset.secFold;
  const focusedControl = side.contains(document.activeElement) && document.activeElement.closest('.srow-open, .folder-badge, .fav');
  const focusedSession = focusedControl?.closest?.('[data-key]')?.dataset.key;
  const folded = sideFolded(), curKind = state.sel.kind, selectedSid = ['recent', 'structured', 'gemini'].includes(curKind) ? state.sel.id : '';
  let sessionRowKey = selectedSid ? 'recent:' + selectedSid : ['term', 'console'].includes(curKind) && state.sel.id != null ? curKind + ':' + state.sel.id : '';
  const isSys = ['appearance', 'usage', 'gpu', 'vault', 'operator'].includes(curKind);
  const calItems = ((typeof CAL !== 'undefined' && CAL?.data?.items) || []).filter((x) => !(x.kind === 'task' && x.done));
  const now = new Date(), today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const overN = calItems.filter((x) => x.kind === 'task' && !x.done && x.date < today).length, gpuWait = state.gpu?.waiting?.length || 0;
  const fTerms = termsOf(state.sideFilter), matchSide = (...parts) => !fTerms.length || fTerms.every((q) => parts.join(' ').toLowerCase().includes(q));
  const isPlan = curKind === 'calendar' || curKind === 'schedules', appsFolded = localStorage.getItem('hub.side.appsFolded') === '1';
  const reminder = (title, n) => n ? `<span class="snav-count" title="${esc(title)}" aria-label="${esc(title)}">${n}</span>` : '';
  const navigation = `<nav class="snav" aria-label="주요 메뉴">
    <div class="snav-search-row">
      <button type="button" class="snav-search-btn" data-key="cmdk" ${window.HUB_SHORTCUTS.getChord('cmdPalette')?'aria-keyshortcuts="'+esc(window.HUB_SHORTCUTS.getChord('cmdPalette').replace(/^Ctrl\+/, 'Control+'))+'"':''} aria-haspopup="dialog" title="빠른 이동 · 검색${esc(window.HUB_SHORTCUTS.hint('cmdPalette'))}">${ICO.search}<span class="snav-lbl">전체 대화 검색</span><span class="snav-kbd">${esc(window.HUB_SHORTCUTS.getChord('cmdPalette').replaceAll('+',' '))}</span></button>
      <button type="button" class="snav-search-file" data-key="file-search" ${window.HUB_SHORTCUTS.getChord('fileSearch')?'aria-keyshortcuts="'+esc(window.HUB_SHORTCUTS.getChord('fileSearch').replace(/^Ctrl\+/, 'Control+'))+'"':''} aria-haspopup="dialog" aria-label="파일 검색${esc(window.HUB_SHORTCUTS.hint('fileSearch'))}" title="파일 검색${esc(window.HUB_SHORTCUTS.hint('fileSearch'))}">${ICO.folder}</button>
    </div>
    <button type="button" class="snav-item${curKind === 'home' ? ' sel' : ''}" data-key="home" title="홈${esc(window.HUB_SHORTCUTS.hint('navHome'))}">${ICO.home}<span class="snav-lbl">홈</span></button>
    <button type="button" class="snav-item${isPlan ? ' sel' : ''}" data-key="calendar" title="일정${esc(window.HUB_SHORTCUTS.hint('navCalendar'))}">${ICO.calendar}<span class="snav-lbl">일정</span>${reminder(`기한 지난 할 일 ${overN}건`, overN)}</button>
    <button type="button" class="snav-item${isSys ? ' sel' : ''}" data-key="system" title="설정${esc(window.HUB_SHORTCUTS.hint('navSettings'))}">${ICO.settings}<span class="snav-lbl">설정</span>${reminder(`GPU 대기 ${gpuWait}건`, gpuWait)}</button>
    <div class="snav-apps-row">
      <button type="button" class="snav-item${curKind === 'apps' && !state.sel?.id ? ' sel' : ''}" data-key="apps" title="앱${esc(window.HUB_SHORTCUTS.hint('navApps'))}">${ICO.grid}<span class="snav-lbl">앱</span></button>
      <button type="button" class="ghost btn-sm side-see" data-see-apps hidden></button>
      <button type="button" class="ghost icon-btn ssec-fold snav-apps-fold" data-apps-fold="1" aria-label="앱 하위 목록 접기/펼치기" aria-expanded="${!appsFolded}" title="앱 하위 목록 접기/펼치기">${appsFolded ? ICO.chevRight : ICO.chevDown}</button>
    </div>
    <div class="snav-sublist" data-snav-chips="1" aria-label="앱 하위 메뉴"${appsFolded ? ' hidden' : ''}></div>
  </nav>`;

  // Section 0: Dedicated Favorites (Projects + Terminals + Recent Sessions — resolved live items only!)
  const favs = state.favs || new Set();
  const favFolded = folded.has('favs');
  const sgData = getSessionGroupsData();
  const policy = sessionVisibility(projectRuns,sgData,groupBranches && state.recentFilter !== 'live');
  const resolvedFavList = resolvedFavs().filter(entry => entry.kind === 'term' ? policy.visibleTerm(entry.item)
    : entry.kind !== 'sid' || policy.visible(entry.item || {sessionId:entry.sid}));
  const showAllFavs = localStorage.getItem('hub.side.allFavs') === '1';
  const visibleFavList = showAllFavs || fTerms.length ? resolvedFavList : resolvedFavList.slice(0, 2);
  // Favorites, ordering and badges share this render's busy projects.
  const busyProjects = new Set();
  if (state.projects?.length) {
    for (const t of state.terms || []) {
      if (termStateOf(t) !== 'busy') continue;
      const project = projectOfTerm(t);
      if (project) busyProjects.add(project.id);
    }
  }
  const projectBusy = p => busyProjects.has(p.id);
  const favRowsArr = [];
  if (resolvedFavList.length && !favFolded) {
    for (const entry of visibleFavList) {
      const fk = entry.key;
      if (entry.kind === 'proj') {
        const p = entry.item;
        if (!matchSide(p.name, p.cwd || '')) continue;
        const hasBusy = projectBusy(p);
        const isSel = curKind === 'projects' && (state.sel.id || (typeof projectId !== 'undefined' ? projectId : '')) === p.id;
        favRowsArr.push(`<div class="srow${isSel ? ' sel' : ''}" data-key="project:${esc(p.id)}">
          <span class="${hasBusy ? 'dot busy' : 'pj-dot'}"></span>
          <button type="button" class="ghost srow-main srow-open"><span class="srow-t">${esc(p.name)}</span></button>
          <span class="srow-end"><button type="button" class="ghost icon-btn fav on" data-fav="${esc(fk)}" aria-pressed="true" aria-label="즐겨찾기 해제">${ICO.starFill}</button></span>
        </div>`);
      } else if (entry.kind === 'term') {
        const t = entry.item;
        if (projectRuns.previousTerms.has(String(t.id))) continue;
        if (!matchSide(termLabel(t), t.cwd || '')) continue;
        const meta = termStatusMeta(t);
        if (selectedSid && selectedSid === t.sessionId) sessionRowKey = 'term:' + t.id;
        const unread = meta.state === 'idle' && !meta.needsInput && !meta.outcome && state.unreadTerms.has(String(t.id));
        const isBr = !!t.branch?.isBranch;
        const favAct = termActivityTs(t);
        const favAge = meta.state !== 'busy' && favAct ? `<span data-session-age>${esc(ago(favAct))}</span>` : '';
        const favAliasKeys = [...new Set([...(entry.allKeys || [fk]), t.sessionId ? `sid:${t.sessionId}` : '', `term:${t.id}`].filter(Boolean))];
        favRowsArr.push(`<div class="srow${unread ? ' just-done' : ''}" data-key="term:${esc(t.id)}"${isBr ? ` title="${esc(branchTooltip(t.branch))}"` : ''}>
          ${agentIcon(t.operator ? 'operator' : t.agent || 'shell', meta.dot)}
          <button type="button" class="ghost srow-main srow-open"><span class="srow-t">${esc(termLabel(t))}</span><span class="srow-s">${meta.completed ? (unread?'':'<span class="srow-tag done">완료</span>') : sideLiveStateTag(meta.outcome || (meta.needsInput ? 'approval' : meta.checking ? 'checking' : meta.state), meta.dormant)}${calledSessionTag(t)}${favAge}</span></button>
          <span class="srow-end">${branchTagHTML(t.branch, true)}${unread ? '<span class="srow-tag done">미확인 완료</span>' : ''}<button type="button" class="ghost icon-btn fav on" data-fav="${esc(fk)}" data-fav-keys="${esc(favAliasKeys.join(','))}" aria-pressed="true" aria-label="즐겨찾기 해제">${ICO.starFill}</button></span>
        </div>`);
      } else if (entry.kind === 'sid') {
        const sid = entry.sid;
        const r = entry.item;
        if (!r?.branch?.parentSessionId && projectRuns.previousSessions.has(sid)) continue;
        const lbl = r ? sessionLabel(r) : sid.slice(0, 8);
        if (!matchSide(lbl, r?.cwd || '')) continue;
        const isBr = !!r?.branch?.isBranch;
        const live = liveBySid.get(sid);
        const directBusy = typeof isDirectCallRunning === 'function' && isDirectCallRunning(sid);
        const dot = structuredSideState(sid) || (directBusy ? 'busy' : (live ? (live.status === 'busy' ? 'busy' : 'idle') : null));
        favRowsArr.push(`<div class="srow" data-key="recent:${esc(sid)}"${isBr ? ` title="${esc(branchTooltip(r.branch))}"` : ''}>
          ${agentIcon(displayAgent(r, sid), dot === 'approval' ? 'idle' : dot)}
          <button type="button" class="ghost srow-main srow-open"><span class="srow-t">${esc(lbl)}</span><span class="srow-s">${localModelLabel(r)}${dot ? sideLiveStateTag(dot) : `<span data-session-age>${esc(r?.mtime ? ago(r.mtime) : '기록')}</span>`}</span></button>
          <span class="srow-end">${branchTagHTML(r?.branch, true)}<button type="button" class="ghost icon-btn fav on" data-fav="${esc(fk)}" aria-pressed="true" aria-label="즐겨찾기 해제">${ICO.starFill}</button></span>
        </div>`);
      }
    }
  }
  let favorites = '';
  if (resolvedFavList.length) {
    const favCountLabel = fTerms.length && !favFolded ? `${favRowsArr.length}/${resolvedFavList.length}` : String(resolvedFavList.length);
    favorites = `<div class="ssec" data-side-favs="1" data-side-sec="favs">
      <div class="ssec-hd">
        ${foldBtnHTML('favs', favFolded, '즐겨찾기')}
        <span class="ssec-title" data-key="terms-favs"><span style="color:var(--star);display:inline-flex">${ICO.starFill}</span> 즐겨찾기 <span class="srow-meta">${favCountLabel}</span></span>
        ${!favFolded && resolvedFavList.length>1 ? `<button class="ghost icon-btn btn-sm" data-sort-favs title="즐겨찾기 순서 변경" aria-label="즐겨찾기 순서 변경">${SIDE_ORDER_ICO}</button>` : ''}
        ${!favFolded && !fTerms.length && resolvedFavList.length > 2 ? `<button type="button" class="ghost btn-sm side-see" data-see-favs aria-expanded="${showAllFavs}">${showAllFavs ? '줄이기' : '모두 보기'}</button>` : ''}
      </div>
      ${favFolded ? '' : (favRowsArr.join('') || '<div class="srow-empty">필터 일치 항목 없음</div>')}
    </div>`;
  }

  // Section 1: Projects (collapsible; projects with active busy terminals float to top)
  const stableOrder = sideOrderMode() === 'stable';
  const projects = [...(state.projects || [])]
    .filter((p) => matchSide(p.name, p.cwd || ''))
    .sort((a, b) => {
      if (!!a.archivedAt!==!!b.archivedAt) return a.archivedAt?1:-1;
      return stableOrder ? 0 : Number(projectBusy(b)) - Number(projectBusy(a));
    });
  const pjBusyN = projects.filter(projectBusy).length;
  const pjFolded = folded.has('projects') && !fTerms.length;
  const activePid = curKind === 'projects' ? (state.sel.id || (typeof projectId !== 'undefined' ? projectId : '') || projects[0]?.id) : '';
  const pjRows = pjFolded ? '' : (projects.map((p) => {
    const tasks = p.tasks || [];
    const done = tasks.filter((t) => t.stage === 'done').length;
    const total = tasks.length;
    const versions = p.versions || [];
    const workingVer = [...versions].reverse().find((v) => tasks.some((t) => (t.version || '') === v.number && t.stage !== 'done'));
    const ver = workingVer || versions.at(-1) || null;
    const verTasks = ver ? tasks.filter((t) => (t.version || '') === ver.number) : [];
    const verDone = verTasks.filter((t) => t.stage === 'done').length;
    const hasBusy = projectBusy(p);
    const isSel = curKind === 'projects' && activePid === p.id;
    const fk = `proj:${p.id}`, isStar = favs.has(fk);
    const metaLabel = p.archivedAt?'보관':p.pausedAt?'일시정지':ver
      ? (verDone < verTasks.length ? `v${ver.number} · ${verDone}/${verTasks.length}` : `v${ver.number}`)
      : `${done}/${total}`;
    const rowTitle = `${p.name}${ver ? ` · v${ver.number}` : ''} (${done}/${total})`;
    return `<div class="srow${isSel ? ' sel' : ''}" data-key="project:${esc(p.id)}" title="${esc(rowTitle)}">
      <span class="${hasBusy ? 'dot busy' : 'pj-dot'}"></span>
      <button type="button" class="ghost srow-main srow-open"><span class="srow-t">${esc(p.name)}</span></button>
      <span class="srow-end">
        <button type="button" class="ghost icon-btn fav${isStar ? ' on' : ''}" data-fav="${esc(fk)}" aria-pressed="${isStar}" aria-label="${isStar ? '즐겨찾기 해제' : '즐겨찾기'}">${isStar ? ICO.starFill : ICO.star}</button>
        ${hasBusy ? `<span class="srow-tag busy">${ver ? `v${esc(ver.number)} · ` : ''}실행 중</span>` : `<span class="srow-meta">${esc(metaLabel)}</span>`}
      </span>
    </div>`;
  }).join('') || (fTerms.length ? '<div class="srow-empty">필터 일치 항목 없음</div>' : ''));
  const { replies, attention } = attentionItems();
  syncAttentionShortcut(replies, attention);
  let h = `${navigation}<div class="ssec" data-side-sec="proj">
    <div class="ssec-hd${curKind === 'projects' ? ' is-current' : ''}">
      ${foldBtnHTML('projects', pjFolded, '프로젝트')}
      <button type="button" class="ghost ssec-title" data-key="projects"${curKind === 'projects' ? ' aria-current="page"' : ''}>프로젝트 <span class="srow-meta">${projects.length}</span>${pjFolded && pjBusyN ? `<span class="srow-tag busy">실행 ${pjBusyN}</span>` : ''}</button>
      <button class="ghost icon-btn ssec-act" data-side-new-project="1" title="새 프로젝트 만들기" aria-label="새 프로젝트 만들기">${ICO.plus}</button>
    </div>
    ${pjRows}
  </div>${favorites}`;

  // Unified Recent Conversations & Active Terminals
  const rf = state.recentFilter || '', sf = state.sideStatusFilter || '', agent = state.recentAgent;
  const matchesAgent = item => !agent || (item?.agent || 'claude') === agent, filtering = fTerms.length || agent || rf || sf;
  const showBranchFolders = groupBranches && rf !== 'live', showProjTerms = rf === 'live' || !!state.showProjectTerms || !!state.termGroupByProject || !!fTerms.length;
  const allCons = sortConsolesForSide(visibleConsoles()).filter((c) => !policy.assigned({kind:'console',item:c})?.hidden && sessionOfConsole(c)?.agent && (!fTerms.length || matchSide(consoleLabel(c), '콘솔')));
  const allTerms = sortTermsForSide(state.terms || []).filter(t => t.agent && policy.visibleTerm(t)).filter((t) => !fTerms.length || matchSide(termLabel(t), t.cwd || '', projectOfTerm(t)?.name || '', t.agent || '', showBranchFolders ? t.branch?.rootTitle || t.branch?.parentTitle || '' : ''));
  const hiddenProjTerms = showProjTerms ? 0 : allTerms.filter((t) => matchesAgent(t) && isProjectSubSession(t)).length;
  const cons = allCons.filter(c => matchesAgent(sessionOfConsole(c)));
  const terms = allTerms.filter(t => matchesAgent(t) && (showProjTerms || !isProjectSubSession(t) || (showBranchFolders && t.branch?.parentSessionId)));
  const fbtn = (val, label, cnt = 0) => `<button type="button" data-rfilt="${val}" title="${val ? '실행·입력 대기·유휴 전 터미널과 최근 2시간 이내 API 대화' : '전체'}" aria-pressed="${rf === val}" class="${rf === val ? 'on' : ''}">${label}${cnt ? ` <span class="seg-cnt">${cnt}</span>` : ''}</button>`;
  const busyCount = terms.filter((t) => termStateOf(t) === 'busy').length + cons.filter((c) => consoleStateOf(c) === 'busy').length;
  const activeTerms = terms.filter((t) => { const meta = termStatusMeta(t, now); return meta.state !== 'exited' && !meta.dormant; }), activeTermCount = activeTerms.length + cons.length;
  const favShownAbove = !sideFavsInList() && resolvedFavList.length > 0 && !favFolded;
  const favEntryKeys = new Set(favShownAbove ? visibleFavList.flatMap((e) => [...(e.allKeys || [e.key]), e.kind === 'term' ? `term:${e.item.id}` : '', e.kind === 'term' && e.item.sessionId ? `sid:${e.item.sessionId}` : '']).filter(Boolean) : []);
  const notFavAbove = (entry) => !favShownAbove || !sessionKeysForEntry(entry).some((k) => favEntryKeys.has(k));

  const attentionKeySet = new Set([...replies, ...attention].map((item) => item.key).filter(Boolean));
  const baseTerms = rf === 'live' ? activeTerms : terms;
  const needsAttention = (t) => {
    const meta = termStatusMeta(t, now);
    if (sideAttentionReason(t)) return true;
    if (t.exited === null && (['not-sent', 'uncertain'].includes(t.queuedChatState) || t.needsInput)) return true;
    if (typeof chatSendRecovery !== 'undefined' && chatSendRecovery.get(`term:${t.id}`)?.error) return true;
    if (meta.state !== 'exited' && (meta.outcome === 'failed' || meta.outcome === 'stopped')) return true;
    return attentionKeySet.has(`term:${t.id}`) || (!!t.sessionId && attentionKeySet.has(`recent:${t.sessionId}`));
  };
  const attentionTerms = new Set(baseTerms.filter(needsAttention)), termNeedsAttention = t => attentionTerms.has(t);
  const statuses = new Map(baseTerms.map(t => {
    if (termNeedsAttention(t)) return [t,'attention'];
    const meta = termStatusMeta(t, now);
    if (meta.state === 'busy') return [t,'busy'];
    if (state.unreadTerms.has(String(t.id))) return [t,'done'];
    return [t, meta.state !== 'idle' || meta.dormant ? '' : meta.completed ? 'done' : meta.checking ? '' : 'waiting'];
  }));
  const termIsBusy = t => statuses.get(t) === 'busy', termIsDone = t => statuses.get(t) === 'done', termIsWaiting = t => statuses.get(t) === 'waiting';
  const visibleBaseTerms = baseTerms.filter((t) => notFavAbove({ kind: 'term', item: t })), visibleCons = cons.filter((c) => notFavAbove({ kind: 'console', item: c }));
  const statusAttentionCnt = visibleBaseTerms.filter(termNeedsAttention).length;
  const statusBusyCnt = visibleBaseTerms.filter(termIsBusy).length + visibleCons.filter((c) => consoleStateOf(c) === 'busy').length;
  const statusWaitCnt = visibleBaseTerms.filter(termIsWaiting).length + visibleCons.filter(c => consoleStateOf(c) === 'idle').length;
  const statusDoneCnt = visibleBaseTerms.filter(termIsDone).length;
  const shownTerms = sf === 'attention' ? baseTerms.filter(termNeedsAttention) : sf === 'busy' ? baseTerms.filter(termIsBusy) : sf === 'waiting' ? baseTerms.filter(termIsWaiting) : sf === 'done' ? baseTerms.filter(termIsDone) : baseTerms;
  const shownCons = sf === 'busy' ? cons.filter((c) => consoleStateOf(c) === 'busy') : sf === 'waiting' ? cons.filter(c => consoleStateOf(c) === 'idle') : sf ? [] : cons;
  const unreadDone = visibleBaseTerms.filter(t => state.unreadTerms.has(String(t.id)) && termIsDone(t)).length;
  const statusButton = (val, label, count = 0) => {
    const pending = val === 'done' ? unreadDone : val === 'attention' ? count : 0;
    const name = label + (val ? ` ${count}건` : '') + (val === 'done' && pending ? `, 미확인 완료 ${pending}건` : '');
    const number = pending || count;
    const badge = number ? `<b class="${pending ? 'status-alert' : 'seg-cnt'}${number > 9 ? ' many' : ''}">${val === 'done' && pending ? '새 ' : ''}${number > 99 ? '99+' : number}</b>` : '';
    return `<button type="button" class="ghost side-status-chip" data-sfilt="${val}" aria-pressed="${sf === val}"
      aria-label="${name}" title="${name}">${label}${badge}</button>`;
  };
  const statusSummary = `<div class="side-status-chips" role="group" aria-label="세션 상태 필터">
    ${statusButton('', '전체')}${statusButton('attention', '확인 필요', statusAttentionCnt)}
    ${statusButton('waiting', '대기', statusWaitCnt)}${statusButton('busy', '실행 중', statusBusyCnt)}${statusButton('done', '완료', statusDoneCnt)}
  </div>`;
  const seenSids = new Set([
    ...shownTerms.map(t => t.sessionId),
    ...shownCons.map(c => sessionOfConsole(c)?.sessionId),
  ].filter(Boolean));
  const recentMap = new Map((state.recent || []).map((r) => [r.sessionId, r]));
  const combinedLive = [
    ...shownTerms.map((t) => ({ kind: 'term', rank: SIDE_LIVE_RANK[termStateOf(t)] ?? 9, item: t })),
    ...shownCons.map((c) => ({ kind: 'console', rank: SIDE_LIVE_RANK[consoleStateOf(c)] ?? 9, item: c })),
  ];

  const isBranchRelated = r => showBranchFolders && policy.related(r);
  const activeApiById = new Map((state.activeApiChats || []).map(chat => [chat.sessionId,chat]));
  const available = policy.records(agent).filter(r => !seenSids.has(r.sessionId)
    && (!fTerms.length || matchSide(sessionLabel(r),r.cwd || '', r.agent || '',showBranchFolders ? r.branch?.rootTitle || r.branch?.parentTitle || '' : '')));
  const liveRecord = r => liveBySid.has(r.sessionId) || activeApiById.has(r.sessionId);
  const rawRecent = sf ? [] : (rf === 'live' ? available.filter(liveRecord) : available);
  const hiddenProjRecent = showProjTerms ? 0 : rawRecent.filter(r => !policy.general(r)).length;
  const hiddenProjCount = hiddenProjTerms + hiddenProjRecent;
  const unlinkedRecent = rawRecent.filter(r => showProjTerms || policy.general(r))
    .map(r => ({ kind:'recent', rank:liveRecord(r) ? 0 : 9, item:r }));
  const order = sideOrderMode() === 'stable' ? stableEntryCompare : (a,b) => compareUnifiedEntries(a,b,recentMap);
  const unifiedEntries = [...combinedLive, ...unlinkedRecent].filter(notFavAbove).sort(order);
  // History links can be represented by a live terminal, a console or an older favorite.
  if (selectedSid && seenSids.has(selectedSid)) {
    const matches = unifiedEntries.filter(e =>
      (e.kind === 'console' ? sessionOfConsole(e.item) : e.item)?.sessionId === selectedSid);
    const match = matches.find(e => e.kind === 'term' && e.item.exited === null)
      || matches.find(e => e.kind === 'console') || matches[0];
    if (match) sessionRowKey = match.kind + ':' + match.item.id;
  }
  if (sf === 'done' && unreadDone) {
    const unread = entry => Number(state.unreadTerms.has(String(entry.item.id)));
    unifiedEntries.sort((a, b) => unread(b) - unread(a));
  }
  const liveCount = activeTermCount + available.filter(r => liveRecord(r) && (showProjTerms || policy.general(r))).length;
  const groupButton = `<button type="button" class="ghost icon-btn side-group-btn" data-side-group title="그룹 지정" aria-label="그룹 지정">${ICO.folder}</button>`;
  const rowMenu = '<button type="button" class="ghost icon-btn" data-side-actions aria-label="세션 작업 더보기" aria-haspopup="menu" aria-expanded="false">'+ICO.more+'</button>';
  const renderUnifiedRow = (entry, bucketKey = '_ungrouped', leading = '') => {
    const pkey = sessionKeysForEntry(entry)[0] || '';
    const dragAttrs = pkey && bucketKey ? ` data-srow-drag="1" data-srow-bucket="${esc(bucketKey)}" data-srow-pkey="${esc(pkey)}"` : '';
    if (entry.kind === 'term') {
      const t = entry.item, meta = termStatusMeta(t), st = meta.state, dot = meta.dot, kind = t.operator ? 'operator' : t.agent || 'shell', pj = projectOfTerm(t), idStr = String(t.id);
      const unread = st === 'idle' && !meta.needsInput && !meta.outcome && state.unreadTerms.has(idStr), fk = favKeyOf(`term:${idStr}`);
      const allFavKeys = [...new Set([...(entry.allKeys || [fk]), t.sessionId ? `sid:${t.sessionId}` : '', `term:${idStr}`].filter(Boolean))], isStar = allFavKeys.some((k) => favs.has(k));
      const subKindTag = t.operator ? '<span class="srow-tag">관제</span>' : (!t.agent ? '<span class="srow-tag">셸</span>' : '');
      const branch = branchForEntry(entry) || t.branch, brTip = branchTooltip(branch), lastActivity = termActivityTs(t, recentMap), activityTip = lastActivity ? `마지막 활동 ${new Date(lastActivity).toLocaleString('ko-KR')}` : '';
      const tags = [
        t.hibernation ? '<span class="srow-tag">절전</span>' : sideAttentionReason(t) ? `<span class="srow-tag srow-status approval" title="${esc(t.stallReason?.hint || '')}">${esc(sideAttentionReason(t))}</span>` : termIsDone(t) ? (unread ? '' : '<span class="srow-tag done">완료</span>') : sideLiveStateTag(meta.outcome || (meta.needsInput ? 'approval' : meta.checking ? 'checking' : st), meta.dormant),
        st === 'idle' && !meta.outcome && !sideAttentionReason(t) && t.stallReason?.code === 'test_fail' && t.stallReason.label ? `<span class="srow-tag warn" title="${esc(t.stallReason.hint || '')}">${esc(t.stallReason.label)}</span>` : '',
        unread && st !== 'busy' ? '<span class="srow-tag done">미확인 완료</span>' : '',
        calledSessionTag(t),
        branchTagHTML(branch, true), subKindTag,
        st !== 'busy' && lastActivity ? `<span data-session-age>${esc(ago(lastActivity))}</span>` : '',
      ].filter(Boolean).join('');
      const closeTermBtn = t.operator
        ? ''
        : `<button type="button" class="side-close-term danger ghost icon-btn" data-close-term="${esc(t.id)}" title="${st === 'exited' ? '목록에서 제거' : '세션 종료'}" aria-label="${st === 'exited' ? '목록에서 제거' : '세션 종료'}">${ICO.trash}</button>`;
      return `<div class="srow${unread ? ' just-done' : ''}" data-key="term:${esc(t.id)}"${dragAttrs} title="${esc([termLabel(t), pj?.name, t.cwd, activityTip, brTip].filter(Boolean).join('\n'))}">
        ${leading}${agentIcon(kind, dot)}
        <button type="button" class="ghost srow-main srow-open"><span class="srow-t">${esc(termLabel(t))}</span><span class="srow-s" data-side-draft="${esc(t.sessionId || termDraftKey(t.id))}">${tags}</span></button>
        <span class="srow-end">${canOfferHibernation(t) ? `<button type="button" class="ghost btn-sm" data-term-hibernate="${esc(t.id)}">절전</button>` : ''}${t.operator ? '' : groupButton}${unread ? '<span class="srow-unread" title="방금 작업 완료"></span>' : ''}${fk ? `<button type="button" class="ghost icon-btn fav${isStar ? ' on' : ''}" data-fav="${esc(fk)}" data-fav-keys="${esc(allFavKeys.join(','))}" aria-pressed="${isStar}" aria-label="${isStar ? '즐겨찾기 해제' : '즐겨찾기'}">${isStar ? ICO.starFill : ICO.star}</button>` : ''}${closeTermBtn}${t.operator ? '' : rowMenu}</span>
      </div>`;
    }
    if (entry.kind === 'console') {
      const c = entry.item;
      const st = consoleStateOf(c);
      const cs = sessionOfConsole(c);
      return `<div class="srow" data-key="console:${esc(c.id)}"${pkey && bucketKey ? ` data-srow-bucket="${esc(bucketKey)}" data-srow-pkey="${esc(pkey)}"` : ''}>
        ${leading}${agentIcon(displayAgent(cs) || 'shell', st === 'busy' ? 'busy' : 'idle')}
        <button type="button" class="ghost srow-main srow-open"><span class="srow-t">${esc(consoleLabel(c))}</span><span class="srow-s">${sideLiveStateTag(st)}<span class="srow-tag con">콘솔</span></span></button>
      </div>`;
    }
    const r = entry.item, ag = displayAgent(r), fk = `sid:${r.sessionId}`, on = favs.has(fk), brTip = branchTooltip(r.branch);
    const liveProc = liveBySid.get(r.sessionId), directBusy = typeof isDirectCallRunning === 'function' && isDirectCallRunning(r.sessionId);
    const liveDot = structuredSideState(r.sessionId) || (directBusy ? 'busy' : (liveProc ? (liveProc.status === 'busy' ? 'busy' : 'idle') : null));
    const delRecTitle = '기록 삭제', delRecAria = `기록 삭제: ${sessionLabel(r)}`, apiChat = activeApiById.get(r.sessionId), completedStatus = apiChat?.status;
    const completed = { done: '완료', failed: '실패', stopped: '중단' }[completedStatus], completedClass = completedStatus === 'done' ? ' done' : completedStatus === 'failed' ? ' failed' : '';
    const age = liveDot && !completed ? '' : apiChat ? (completed ? ago(apiChat.mtime) : '') : ago(r.mtime);
    const subHTML = [
      localModelLabel(r),
      liveDot ? sideLiveStateTag(liveDot) : completed ? '<span class="srow-tag' + completedClass + '">' + completed + '</span>' : '',
      r.ideOnly ? '<span class="badge" title="Antigravity IDE 전용 세션 (입력 시 새 CLI 세션으로 자동 인계)">IDE</span>' : '',
      branchTagHTML(r.branch, true),
      age ? `<span data-session-age>${esc(age)}</span>` : '',
    ].filter(Boolean).join('');
    return `<div class="srow" data-key="recent:${esc(r.sessionId)}"${dragAttrs} title="${esc([sessionLabel(r), r.cwd, brTip].filter(Boolean).join('\n'))}">
      ${leading}${agentIcon(ag, liveDot === 'approval' ? 'idle' : liveDot)}
      <button type="button" class="ghost srow-main srow-open"><span class="srow-t">${esc(sessionLabel(r))}</span><span class="srow-s" data-side-draft="${esc(r.sessionId)}">${subHTML}</span></button>
      <span class="srow-end">
        ${groupButton}
        <button type="button" class="ghost icon-btn fav${on ? ' on' : ''}" data-fav="${esc(fk)}" aria-pressed="${on}" aria-label="${on ? '즐겨찾기 해제' : '즐겨찾기'}">${on ? ICO.starFill : ICO.star}</button>
        ${IS_REMOTE ? '' : `<button class="record-delete danger ghost icon-btn" data-hide-record="${esc(r.sessionId)}" title="${delRecTitle}" aria-label="${esc(delRecAria)}">${ICO.trash}</button>`}${rowMenu}
      </span>
    </div>`;
  };

  const hasCustomGroups = sgData.groups.length > 0, branchRecords = new Map();
  for (const item of [...(state.live || []), ...recentMap.values(), ...rawRecent, ...(state.terms || [])]) {
    if (item.sessionId && (item.branch?.parentSessionId || !branchRecords.has(item.sessionId))) branchRecords.set(item.sessionId, item);
  }
  const sessionForEntry = entry => entry.kind === 'console' ? sessionOfConsole(entry.item) : entry.item;
  const branchForEntry = entry => {
    const session = sessionForEntry(entry);
    return session?.branch?.parentSessionId ? session.branch : branchRecords.get(session?.sessionId)?.branch;
  };
  const { parentOf, assigned:assignedGroupForEntry } = policy;
  const projectForEntry = (entry) => {
    const parent = parentOf(entry);
    const project = entry.kind === 'term' ? projectOfTerm(entry.item) || (parent && (parent.id ? projectOfTerm(parent) : projectOfSession(parent.sessionId)))
      : entry.kind === 'console' ? projectOfSession(sessionOfConsole(entry.item)?.sessionId)
        : (state.projects || []).find((p) => p.id === entry.item.projectId)
          || projectOfSession(entry.item.sessionId) || projectOfSession(entry.item.branch?.parentSessionId);
    return project;
  };
  sideSortEntries = new Map();
  for (const entry of unifiedEntries) {
    // Project rows share the saved order for ungrouped sessions; their headers stay in place.
    const group = state.termGroupByProject && projectForEntry(entry) ? null : assignedGroupForEntry(entry);
    if (group?.hidden) continue;
    const bucket = group?.id || '_ungrouped';
    if (!sideSortEntries.has(bucket)) sideSortEntries.set(bucket, []);
    sideSortEntries.get(bucket).push(entry);
  }
  const entryBusy = (entry) => (
    entry.kind === 'term' ? termStateOf(entry.item) === 'busy'
      : entry.kind === 'console' ? consoleStateOf(entry.item) === 'busy'
        : (structuredSideState(entry.item?.sessionId) === 'busy' || liveBySid.get(entry.item?.sessionId)?.status === 'busy' ||
          (typeof isDirectCallRunning === 'function' && isDirectCallRunning(entry.item?.sessionId)))
  );
  const renderCustomGroupBlock = (g, items) => {
    const orderedItems = sortEntriesForBucket(items, g.id, sgData, recentMap);
    const gFoldKey = `sgrp:${g.id}`;
    const gFolded = folded.has(gFoldKey) && !fTerms.length;
    const gBusy = orderedItems.filter(entryBusy).length;
    return `<div class="sgrp-block" data-sgrp-id="${esc(g.id)}">
      <div class="sgrp-hd" data-sgrp-drag="${esc(g.id)}" title="드래그하여 그룹 순서 변경 · 세션을 끌어다 놓으면 이 그룹으로 이동">
        ${foldBtnHTML(gFoldKey, gFolded, g.name)}
        <span class="sgrp-dot" style="background:${esc(g.color)}"></span>
        <span class="sgrp-name" data-sec-fold="${esc(gFoldKey)}">${esc(g.name)}</span>
        <span class="srow-meta">${orderedItems.length}</span>
        ${gFolded && gBusy ? `<span class="srow-tag busy">실행 ${gBusy}</span>` : ''}
        <button type="button" class="ghost icon-btn sgrp-act" data-sgrp-note="${esc(g.id)}" data-filled="${!!g.hasNote}" title="${'그룹 위키 열기'}" aria-label="${esc(g.name)} · 그룹 위키">${ICO.list}<span class="sgrp-wiki-label">위키</span></button>
        <button type="button" class="ghost icon-btn sgrp-act" data-sgrp-new="${esc(g.id)}" title="그룹에서 새 세션 열기" aria-label="그룹에서 새 세션 열기">${ICO.plus}</button>
      </div>
      ${gFolded ? '' : `<div class="sgrp-body">${renderBranchRows(g.id, orderedItems, g.id) || '<div class="srow-empty" style="padding-left:22px">여기로 세션을 드래그하세요</div>'}</div>`}
    </div>`;
  };
  const renderUngrouped = items => {
    const rows = list => renderBranchRows('_ungrouped', list, '_ungrouped');
    if (fTerms.length || rf === 'live') return rows(items);
    let history = 0;
    const first = items.filter(entry => {
      if (entry.kind !== 'recent' || entry.rank === 0 || isBranchRelated(entry.item)) return true;
      const sid = entry.item.sessionId;
      if (state.sel.id === sid || favs.has('sid:' + sid)) return true;
      return ++history <= 12;
    });
    if (history <= 12) return rows(items);
    return rows(side._allHistory ? items : first) +
      `<button type="button" class="ghost btn-sm" data-more-history aria-expanded="${!!side._allHistory}">${side._allHistory ? '이전 대화 접기' : '이전 대화 더 보기'} · ${history-12}</button>`;
  };
  const renderBranchRows = (scope, items, bucket) => {
    if (!showBranchFolders) return items.map(entry => renderUnifiedRow(entry, bucket)).join('');
    const families = new Map(), bySession = new Map(), groupFor = entry => assignedGroupForEntry(entry)?.id || '';
    for (const entry of items) {
      if (entry.kind === 'term' || entry.kind === 'console') continue;
      const sid = sessionForEntry(entry)?.sessionId; if (!sid) continue;
      if (!bySession.has(sid)) bySession.set(sid, new Map());
      const entries = bySession.get(sid), group = groupFor(entry);
      if (!entries.has(group)) entries.set(group, []);
      entries.get(group).push(entry);
    }
    const roots = new Map(), familyKey = (group, sid) => JSON.stringify([group, sid]);
    for (const entry of items) {
      if (entry.kind === 'term' || entry.kind === 'console') continue;
      const group = groupFor(entry), path = sideBranchPath(branchForEntry(entry), branchRecords);
      const boundary = path.findLastIndex(part => { const known = bySession.get(part.id); return known ? !known.has(group) : (groupOfSessionKeys([`sid:${part.id}`], sgData)?.id || '') !== group; });
      path.splice(0, boundary + 1);
      const root = path[0]; if (!root) continue;
      const family = familyKey(group, root.id); roots.set(entry, family);
      if (!families.has(family)) families.set(family, { ...root, entries: bySession.get(root.id)?.get(group) || [], children: new Map() });
      let parent = families.get(family);
      const session = sessionForEntry(entry), leafId = session?.sessionId || `term:${entry.item.id}`, visited = new Set([root.id, leafId]);
      for (const part of path.slice(1)) { if (visited.has(part.id)) continue; visited.add(part.id); if (!parent.children.has(part.id)) parent.children.set(part.id, { ...part, children: new Map() }); parent = parent.children.get(part.id); }
      if (!parent.children.has(leafId)) parent.children.set(leafId, { id: leafId, children: new Map() });
      (parent.children.get(leafId).entries ||= []).push(entry);
    }

    const shown = new Set();
    return items.map(entry => {
      if (entry.kind === 'term' || entry.kind === 'console') return renderUnifiedRow(entry, bucket);
      const group = groupFor(entry);
      const familyId = roots.get(entry) || familyKey(group, sessionForEntry(entry)?.sessionId);
      const family = families.get(familyId);
      if (!family) return renderUnifiedRow(entry, bucket);
      if (shown.has(familyId)) return '';
      shown.add(familyId);
      const key = `branch:${encodeURIComponent(scope)}:${encodeURIComponent(familyId)}`;
      const activity = new Map();
      function newest(node) {
        if (!activity.has(node)) {
          const own = Math.max(0, ...(node.entries || []).map(entry => entryActivityTs(entry, recentMap)));
          activity.set(node, Math.max(own, ...[...node.children.values()].map(newest)));
        }
        return activity.get(node);
      }

      function renderNode(node, depth = 0) {
        const first = node.entries?.[0];
        const title = first?.kind === 'term' ? termLabel(first.item)
          : node.title || sessionLabel(branchRecords.get(node.id), node.id);
        const foldKey = depth ? `${key}:${encodeURIComponent(node.id)}` : key;
        const expandable = node.children.size > 0;
        const collapsed = folded.has(foldKey) && !fTerms.length;
        const leading = (expandable ? foldBtnHTML(foldKey, collapsed, title) : '')
          + (depth > 3 ? `<span class="srow-meta" title="${isEnUI() ? 'Branch depth' : '분기 단계'} ${depth}">${depth}</span>` : '');
        const row = first ? node.entries.map((entry, index) => renderUnifiedRow(entry, null, index ? '' : leading)).join('')
          : `<div class="srow">${leading}${ICO.branch}<button type="button" class="ghost srow-main srow-open" data-branch-original="${esc(node.id)}" title="${esc(title)}"><span class="srow-t">${esc(title)}</span></button></div>`;
        const line = `<div class="branch-tree-line" data-branch-node="${esc(node.id)}" style="--branch-depth:${Math.min(depth, 3)}">${row}</div>`;
        if (!expandable || collapsed) return line;
        const children = [...node.children.values()];
        children.sort((a, b) => newest(b) - newest(a));
        return line + children.map(child => renderNode(child, depth + 1)).join('');
      }

      return `<div class="sgrp-block" data-branch-family="${esc(family.id)}">${renderNode(family)}</div>`;
    }).join('');
  };

  const recFolded = folded.has('recent') && !fTerms.length;
  let recentRows = '';
  const staleDays = readSideStaleDaysGlobal();
  const staleGroupDaysMap = readSideStaleGroupDaysMap();
  const staleDaysForEntry = (entry) => {
    const cg = assignedGroupForEntry(entry);
    if (cg && Object.prototype.hasOwnProperty.call(staleGroupDaysMap, cg.id)) {
      const n = Number(staleGroupDaysMap[cg.id]);
      if (Number.isFinite(n) && n >= 0) return n;
    }
    return staleDays;
  };
  const entryActivityTs = (entry) => {
    if (entry.kind === 'term') return termActivityTs(entry.item, recentMap);
    if (entry.kind === 'recent') return Number(entry.item?.mtime || 0);
    return now;
  };
  const entryIsStale = (entry) => {
    const days = staleDaysForEntry(entry);
    if (!(days > 0)) return false;
    if (entry.kind === 'console') return false;
    if (entryBusy(entry)) return false;
    if (entry.kind === 'term') {
      const t = entry.item;
      if (sessionRowKey === 'term:' + t.id) return false;
      if (termNeedsAttention(t) || state.unreadTerms.has(String(t.id))) return false;
    } else if (entry.kind === 'recent') {
      const r = entry.item;
      if (sessionRowKey === 'recent:' + r.sessionId) return false;
      if (liveRecord(r)) return false;
    }
    const ts = entryActivityTs(entry);
    return ts > 0 && (now - ts) >= days * 24 * 3600 * 1000;
  };
  const freshEntries = [];
  const staleEntries = [];
  for (const entry of unifiedEntries) {
    if (!fTerms.length && entryIsStale(entry)) staleEntries.push(entry);
    else freshEntries.push(entry);
  }
  const renderStaleFolder = () => {
    if (!staleEntries.length) return '';
    const staleOpen = !!state.sideStaleOpen;
    let bodyHtml = '';
    const grouped = new Map();
    const ungroupedStale = [];
    for (const entry of staleEntries) {
      const cg = assignedGroupForEntry(entry);
      const pj = state.termGroupByProject ? projectForEntry(entry) : null;
      if (pj) {
        const gk = `pj:${pj.id}`;
        if (!grouped.has(gk)) grouped.set(gk, { id: gk, label: pj.name, color: '', isProj: true, items: [] });
        grouped.get(gk).items.push(entry);
      } else if (cg && !cg.hidden) {
        if (!grouped.has(cg.id)) grouped.set(cg.id, { id: cg.id, label: cg.name, color: cg.color, isProj: false, items: [] });
        grouped.get(cg.id).items.push(entry);
      } else {
        ungroupedStale.push(entry);
      }
    }
    staleGroups = [...grouped.values()];
    if (ungroupedStale.length) staleGroups.push({label:'미분류', items:ungroupedStale});
    if (staleOpen) {
      if (grouped.size > 0) {
        const parts = [];
        for (const g of grouped.values()) {
          const ordered = [...g.items].sort((a, b) => entryActivityTs(b) - entryActivityTs(a));
          const dot = g.isProj
            ? '<span class="pj-dot"></span>'
            : `<span class="sgrp-dot" style="background:${esc(g.color || 'var(--muted)')}"></span>`;
          parts.push(`<div class="sgrp-lbl" style="display:flex;align-items:center;gap:6px;padding-left:14px">${dot}<span>${esc(g.label)}</span><span class="srow-meta" style="margin-left:auto">${ordered.length}</span></div>${renderBranchRows(`_stale:${g.id}`, ordered, '_stale')}`);
        }
        if (ungroupedStale.length) {
          const orderedU = [...ungroupedStale].sort((a, b) => entryActivityTs(b) - entryActivityTs(a));
          parts.push(`<div class="sgrp-lbl" style="display:flex;align-items:center;gap:6px;padding-left:14px"><span>미분류</span><span class="srow-meta" style="margin-left:auto">${orderedU.length}</span></div>${renderBranchRows('_stale:_ungrouped', orderedU, '_stale')}`);
        }
        bodyHtml = parts.join('');
      } else {
        const orderedStale = [...staleEntries].sort((a, b) => entryActivityTs(b) - entryActivityTs(a));
        bodyHtml = renderBranchRows('_stale', orderedStale, '_stale');
      }
    }
    return `<div class="sgrp-block" data-sgrp-id="_stale_old">
      <div class="sgrp-hd" title="${'기본'} ${staleDays === 0 ? '사용 안 함' : staleDays + '일 이상'} 미사용 (설정·그룹 관리에서 변경 가능)">
        <button type="button" class="ghost icon-btn sgrp-fold" data-stale-fold="1" aria-expanded="${staleOpen}" aria-label="${'장기 미사용'} ${staleOpen ? '접기' : '펼치기'}">${staleOpen ? ICO.chevDown : ICO.chevRight}</button>
        <span class="sgrp-name" data-stale-fold="1" style="cursor:pointer">장기 미사용</span>
        <span class="srow-meta">${staleEntries.length}</span>
        <button type="button" class="ghost btn-sm" data-stale-clean>종료·보관</button>
      </div>
      ${staleOpen ? `<div class="sgrp-body">${bodyHtml}</div>` : ''}
    </div>`;
  };

  if (!recFolded) {
    if (!unifiedEntries.length && (!hasCustomGroups || filtering)) {
      recentRows = `<div class="srow-empty">${rf === 'live' ? '활성 대화 · 터미널 없음' : '최근 기록 없음'}</div>`;
    } else if (state.termGroupByProject) {
      const pjGroups = new Map();
      const customBuckets = new Map(sgData.groups.map((g) => [g.id, []]));
      const ungrouped = [];
      for (const entry of freshEntries) {
        const pj = projectForEntry(entry);
        if (showBranchFolders && assignedGroupForEntry(entry)?.hidden) continue;
        if (pj) {
          const gKey = `pj:${pj.id}`;
          if (!pjGroups.has(gKey)) pjGroups.set(gKey, { id: pj.id, label: pj.name, items: [] });
          pjGroups.get(gKey).items.push(entry);
        } else {
          const cg = assignedGroupForEntry(entry);
          if (cg && customBuckets.has(cg.id)) customBuckets.get(cg.id).push(entry);
          else ungrouped.push(entry);
        }
      }
      const chunks = [];
      for (const g of pjGroups.values()) {
        const orderedItems = sortEntriesForBucket(g.items, '_ungrouped', sgData, recentMap);
        chunks.push(`<div class="sgrp-lbl"><span class="pj-dot"></span>${esc(g.label)}</div>${renderBranchRows(`project:${g.id}`, orderedItems, '_project')}`);
      }
      for (const g of sgData.groups) {
        if (g.hidden) continue;
        const items = customBuckets.get(g.id) || [];
        if (filtering && !items.length) continue;
        chunks.push(renderCustomGroupBlock(g, items));
      }
      if (ungrouped.length) {
        const orderedUngrouped = sortEntriesForBucket(ungrouped, '_ungrouped', sgData, recentMap);
        chunks.push(`<div class="sgrp-block" data-sgrp-id="_ungrouped"><div class="sgrp-lbl">${hasCustomGroups ? '미분류' : '일반 대화 · 터미널'}</div>${renderUngrouped(orderedUngrouped)}</div>`);
      }
      if (staleEntries.length) chunks.push(renderStaleFolder());
      recentRows = chunks.join('');
    } else if (hasCustomGroups) {
      const buckets = new Map(sgData.groups.map((g) => [g.id, []]));
      const ungrouped = [];
      for (const entry of freshEntries) {
        const cg = assignedGroupForEntry(entry);
        if (cg && buckets.has(cg.id)) buckets.get(cg.id).push(entry);
        else ungrouped.push(entry);
      }
      const chunks = [];
      for (const g of sgData.groups) {
        if (g.hidden) continue;
        const items = buckets.get(g.id) || [];
        if (filtering && !items.length) continue;
        chunks.push(renderCustomGroupBlock(g, items));
      }
      if (ungrouped.length || !filtering) {
        const orderedUngrouped = sortEntriesForBucket(ungrouped, '_ungrouped', sgData, recentMap);
        const ugFolded = folded.has('sgrp:_ungrouped') && !fTerms.length;
        const ugBusy = orderedUngrouped.filter(entryBusy).length;
        chunks.push(`<div class="sgrp-block" data-sgrp-id="_ungrouped">
          <div class="sgrp-hd">
            ${foldBtnHTML('sgrp:_ungrouped', ugFolded, '미분류')}
            <span class="sgrp-name" data-sec-fold="sgrp:_ungrouped">미분류</span>
            <span class="srow-meta">${orderedUngrouped.length}</span>
            ${ugFolded && ugBusy ? `<span class="srow-tag busy">실행 ${ugBusy}</span>` : ''}
          </div>
          ${ugFolded ? '' : `<div class="sgrp-body">${renderUngrouped(orderedUngrouped) || '<div class="srow-empty" style="padding-left:22px">미분류 세션 없음</div>'}</div>`}
        </div>`);
      }
      if (staleEntries.length) chunks.push(renderStaleFolder());
      recentRows = chunks.join('');
    } else {
      const orderedFlat = sortEntriesForBucket(freshEntries, '_ungrouped', sgData, recentMap);
      recentRows = renderUngrouped(orderedFlat) + renderStaleFolder();
    }
    if (!recentRows && filtering) recentRows = '<div class="srow-empty">일치하는 세션이 없습니다.</div>';
    const hiddenGroupCount = sgData.groups.filter((g) => g.hidden).length;
    if (hiddenGroupCount > 0) {
      recentRows += `<button type="button" class="srow-empty" data-open-sgrp-mgr="1" style="width:100%;text-align:center;border:0;background:transparent;cursor:pointer;padding:6px 8px">숨긴 그룹 ${hiddenGroupCount}개 · 관리에서 보이기</button>`;
    }
    if (!state.termGroupByProject && !fTerms.length && (hiddenProjCount > 0 || state.showProjectTerms)) {
      const lbl = state.showProjectTerms
        ? '프로젝트 작업 세션 숨기기'
        : `프로젝트 작업 세션 ${hiddenProjCount}개 숨김 · 보기`;
      recentRows += `<button type="button" class="srow-empty" data-toggle-proj-terms="1" style="width:100%;text-align:center;border:0;background:transparent;cursor:pointer;padding:6px 8px">${lbl}</button>`;
    }
    recentRows += `<button type="button" class="srow-empty" data-open-archive="1" style="width:100%;text-align:center;border:0;background:transparent;cursor:pointer;padding:6px 8px">보관된 대화 보기 · 정리</button>`;
  }
  h += `<div class="ssec" data-side-sec="sess">
    <div class="ssec-hd">
      ${foldBtnHTML('recent', recFolded, isEnUI() ? 'Sessions' : '목록')}
      <span class="ssec-title" data-key="terms-recent" title="전체 목록 보기">작업 세션 ${liveCount ? `<span class="srow-meta">${liveCount}</span>` : ''}${recFolded && busyCount ? `<span class="srow-tag busy">실행 ${busyCount}</span>` : ''}</span>
      <span class="ssec-acts">
        <button type="button" class="ghost icon-btn ssec-act" data-hopen-new="1" title="새 대화 · 터미널 열기" aria-label="새 대화 · 터미널 열기">${ICO.plus}</button>
        <button type="button" class="ghost icon-btn ssec-act" data-session-menu aria-label="작업 세션 더보기" title="작업 세션 더보기" aria-haspopup="menu" aria-expanded="false">${ICO.more}</button>
      </span>
    </div>
    ${recFolded ? '' : `<div class="session-filters"><div class="seg sm" role="group" aria-label="대화 · 상태 필터">${fbtn('', '전체')}${fbtn('live', '열림', liveCount)}</div>${sessionAgentPicker()}</div>
      ${statusSummary}
      <div class="side-history"${unifiedEntries.length>8?' data-defer-rows':''}>${recentRows}</div>`}
  </div>`;

  // Section 4: Autonomous Research (collapsible; only when active)
  if (state.researchEnabled && state.research?.length) {
    const resFolded = folded.has('research');
    const rRows = resFolded ? '' : state.research.map((p) => {
      const isSel = curKind === 'research' && state.sel.id === p.slug;
      const dot = p.status === 'blocked' ? 'busy' : p.status === 'running' ? (p.director?.busy ? 'busy' : 'idle') : p.status === 'done' ? 'idle' : 'dead';
      return `<div class="srow${isSel ? ' sel' : ''}" data-key="research:${esc(p.slug)}">
        <span class="dot ${dot}"></span>
        <div class="srow-main"><div class="srow-t">${esc(p.name)}</div><div class="srow-s">${esc(PHASE_KO[p.phase] || p.phase)}</div></div>
      </div>`;
    }).join('');
    h += `<div class="ssec" data-side-sec="res"><div class="ssec-hd">${foldBtnHTML('research', resFolded, '자율 연구')}<span class="ssec-title">자율 연구 <span class="srow-meta">${state.research.length}</span></span></div>${rRows}</div>`;
  }
  const sameRows = side._sidebarHTML === h;
  if (!sameRows || side._sessionRowKey !== sessionRowKey || termDoneMotion.size) {
    const oldHTML = side._sidebarHTML;
    side._sidebarHTML = h;
    side._sessionRowKey = sessionRowKey;
    const first = !side.firstElementChild || side.firstElementChild.classList.contains('session-loading');
    const previous = side.querySelector('.srow.sel');
    const motion = previous && previous.dataset.key !== sessionRowKey && hubSidebarVisible() && !window.hubMotion?.reduced();
    const ages = [];
    const stableRows = (html, collect) => html.replace(/<span data-session-age>([^<&]*)<\/span>/g, (_, age) => { if (collect) ages.push(age); return '<span data-session-age></span>'; });
    const reuse = oldHTML && !termDoneMotion.size && (sameRows || stableRows(oldHTML) === stableRows(h, true));
    const selector = sessionRowKey ? '.srow[data-key="' + CSS.escape(sessionRowKey) + '"]' : '';
    const prevTop = !reuse && side.scrollTop;
    const prevHistoryTop = !reuse && $('.side-history', side)?.scrollTop;
    if (!reuse) patchSideDOM(side, h, sessionRowKey, fillNav);
    const rows = selector ? side.querySelectorAll(selector) : [];
    const selected = motion && rows[0];
    if (reuse && ages.length) side.querySelectorAll('[data-session-age]').forEach((el,i) => { const node = el.firstChild || el; if (ages[i] != null && node.textContent !== ages[i]) node.textContent = ages[i]; });
    for (const row of side.querySelectorAll('.srow.sel')) { if (row.dataset.key === sessionRowKey) continue; row.classList.remove('sel', 'session-slide'); row.querySelector('.srow-open')?.removeAttribute('aria-current'); }
    for (const row of rows) { row.classList.add('sel'); row.querySelector('.srow-open')?.setAttribute('aria-current', 'true'); }
    if (first) side.classList.add('session-reveal');
    if (selected && previous.dataset.key !== selected.dataset.key) {
      const from = reuse ? previous : side.querySelector('.srow[data-key="' + CSS.escape(previous.dataset.key) + '"]');
      const forward = from?.compareDocumentPosition(selected) & Node.DOCUMENT_POSITION_FOLLOWING;
      selected.style.setProperty('--selection-offset', !from ? '0px' : forward ? '-38%' : '38%');
      selected.classList.add('session-slide');
    }
    if (!reuse) {
      if (termDoneMotion.size) {
        for (const row of side.querySelectorAll('.srow.just-done')) if (termDoneMotion.has(row.dataset.key)) { row.classList.add('srow-done-arrived'); window.hubStyleFx?.feedback?.(row.querySelector('.srow-unread') || row, 'unread'); }
        termDoneMotion.clear();
      }
      const historyList = $('.side-history', side);
      if (historyList && prevHistoryTop) historyList.scrollTop = prevHistoryTop;
      if (prevTop) side.scrollTop = prevTop;
      if (focusedNav) [...side.querySelectorAll('.snav-item')].find((nav) => nav.dataset.key === focusedNav)?.focus({ preventScroll: true });
      if (focusedSession) [...side.querySelectorAll('.side-history [data-key]')].find((row) => row.dataset.key === focusedSession)?.querySelector(focusedControl.matches('.fav') ? '.fav' : focusedControl.matches('.folder-badge') ? '.folder-badge' : '.srow-open')?.focus({ preventScroll: true });
      if (filterFocus) {
        const fs = filterFocus.matches('select') ? '[data-session-agent]' : filterFocus.hasAttribute('data-sfilt') ? `[data-sfilt="${filterFocus.dataset.sfilt}"]` : filterFocus.hasAttribute('data-session-menu') ? '[data-session-menu]' : `[data-rfilt="${filterFocus.dataset.rfilt}"]`;
        ($(fs, side) || $('[data-session-menu]', side))?.focus({ preventScroll: true });
      }
      if (focusedBranchFold) $(`button[data-sec-fold="${CSS.escape(focusedBranchFold)}"]`, side)?.focus({ preventScroll: true });
    }
  }
  paintSideLatency(side, Math.round(performance.now() - renderStart));
  paintHubStatusBanner();
  if (booted && state.sel.kind === 'terms' && state.termsTab !== 'active') paintTermsBody();
  if (refreshLists && booted && state.sel.kind === 'home') updateHomeWidget('homeLists',homeListsHTML());
}
const renderTopNav = renderSide;

const sessionRowSelector = '#side .srow[data-key^="term:"], #side .srow[data-key^="recent:"], #side .srow[data-key^="console:"], '
  + '#view .m-row[data-open-term], #view .m-row[data-key^="recent:"], #view .m-row[data-hrecent], '
  + '#view .m-row[data-open-con], #view .card[data-term]';

function calledSessionTag(t) {
  if (!t.agent || !t.calledByTermId) return '';
  const id = esc(t.calledByTermId);
  const title = `호출한 세션 · t:${id}`;
  return `<span class="srow-tag session-call" title="${title}">↳ 호출됨 · t:${id}</span>`;
}

function calledSessions(parentId) {
  const groups = getSessionGroupsData();
  return state.terms.filter(t => t.agent && t.calledByTermId &&
    (parentId == null || t.calledByTermId === String(parentId)) &&
    !sessionGroupForEntry({kind:'term', item:t}, groups)?.hidden);
}

function openCallTerm(id, drawer) {
  const term = state.terms.find(t => String(t.id) === id);
  if (!term) return toast('목록에서 제거된 세션입니다.');
  drawer?.close();
  setSidebarOpen(false);
  select({kind:'term', id}, term.agent ? 'chat' : undefined);
}

function openCalledSessions(calls) {
  const byParent = new Map();
  for (const t of calls) {
    if (!byParent.has(t.calledByTermId)) byParent.set(t.calledByTermId, []);
    byParent.get(t.calledByTermId).push(t);
  }
  const terms = new Map(state.terms.map(t => [String(t.id), t]));
  const d = openDrawer({
    title:`호출된 세션 (${calls.length})`, focus:true,
    bodyHTML:[...byParent].map(([id, items]) => {
      const parent = terms.get(id);
      return `<section class="ops-stack session-call-list">
        <button class="ghost" data-call-open="${esc(id)}" ${parent ? '' : 'disabled'}>
          호출한 세션 · t:${esc(id)} · ${parent ? esc(termLabel(parent)) : '목록에서 제거됨'}
        </button>
        ${items.map(t => {
          const meta = termStatusMeta(t);
          return `<button class="ops-preset-btn" data-call-open="${esc(t.id)}">
            <strong>${esc(termLabel(t))}</strong>
            <span class="ums">t:${esc(t.id)} · ${esc(t.agent)} <span class="badge ${meta.badgeClass}">${esc(meta.label)}</span></span>
          </button>`;
        }).join('')}
      </section>`;
    }).join('')
  });
  d.querySelectorAll('[data-call-open]').forEach(b => b.onclick = () => openCallTerm(b.dataset.callOpen, d));
}

function completionReadAction(term){
  if(!state.features?.manualUnread || !term || term.exited!==null || !completedTurn(term) ||
     !['codex','agy','claude'].includes(term.agent) || term.needsInput || term.startupBlock || interruptedTerm(term))return null;
  const id=String(term.id), doneAt=Number(term.turnEndedAt||term.lastOutputAt);
  if(!term.lastInputAt || !(doneAt>term.lastInputAt))return null;
  const unread=state.unreadTerms.has(id);
  return {label:unread?'완료 읽음 처리':'다시 읽지 않음으로 표시',icon:unread?ICO.check:ICO.bell,onClick:async()=>{
    try{
      const body={id,sessionId:term.sessionId||'',startedAt:term.startedAt,doneAt};
      const before=termReadVersion;
      if(unread)body.at=doneAt;
      const result=await api(unread?'/api/term/seen':'/api/term/unread',{method:'POST',requireOk:true,body});
      receiveTermSeen(unread?{...body,at:result.seenAt??body.at}:result,before);
    }catch(e){toast(e.message,4000,'danger');}
  }};
}
function sessionRowInfo(row) {
  const data = row.dataset;
  const key = data.key || (data.openCon ? `console:${data.openCon}` : data.hrecent ? `recent:${data.hrecent}` : `term:${data.openTerm || data.term}`);
  const [kind, keyId] = key.split(':');
  const term = kind === 'term' ? state.terms.find(t => String(t.id) === keyId) : null;
  const con = kind === 'console' ? state.consoles.find(c => String(c.id) === keyId) : null;
  const session = kind === 'recent' ? recentSession(keyId) : con && sessionOfConsole(con);
  const sid = kind === 'recent' ? keyId : session?.sessionId || resolveTermSessionId(term);
  const id = sid || (term ? `t:${term.id}` : con ? `c:${con.id}` : '');
  const cwd = term?.cwd || session?.cwd || con?.cwd;
  const name = term ? termLabel(term) : con ? consoleLabel(con) : session ? sessionLabel(session)
    : row.querySelector('.srow-t, .m-row-t')?.textContent?.trim();
  return {key,kind,keyId,term,con,session,sid,id,cwd,name};
}

function sessionHintInfo(row) {
  const {key,kind,term,con,session,sid,cwd,name}=sessionRowInfo(row);
  const record=session || state.activeApiChats?.find(s=>s.sessionId===sid);
  const agent=term?.agent || record?.agent;
  const project=term ? projectOfTerm(term) : projectOfSession(sid);
  const branch=term?.branch || record?.branch;
  const item=term || con || record;
  const at=item && entryActivityTs({kind,item});
  const status=term ? sideAttentionReason(term) || termStatusLabel(term) :
    con ? (consoleStateOf(con)==='busy'?'실행 중':'대기') :
    row.querySelector('.srow-status,.srow-tag:is(.done,.failed,.stopped)')?.textContent;
  const fields=[
    ['에이전트',agent==='gemini'?'Gemini':providerName(agent)],
    ['모델',agent==='local' && record?.accountId],
    ['상태',status],
    ['프로젝트',project?.name],
    ['작업 폴더',cwd || record?.cwd],
    ['마지막 활동',at ? new Date(at).toLocaleString(uiLocale()) : ''],
  ];
  if (branch?.isBranch) {
    const parent=branch.parentTitle || branch.parentSessionId?.slice(0,8) || '대화';
    fields.push(['분기 원본',parent+(branch.atIndex!=null?' (#'+(branch.atIndex+1)+')':'')]);
  }
  if (branch?.childCount>0) fields.push([isEnUI()?'Branches':'하위 분기',branch.childCount]);
  let target;
  if (term && !term.operator && !term.projectTask && !term.projectMerge && !term.research && !term.appSession &&
      ['codex','claude','agy','cursor'].includes(agent)) {
    target={termId:String(term.id),...(term.startedAt && {startedAt:term.startedAt}),...(sid && {sessionId:sid})};
  } else if (!term && sid && !record?.auto && !record?.cli) target={sessionId:sid};
  return {key,name,fields:fields.filter(([,value])=>value),target};
}

document.addEventListener('contextmenu', (event) => {
  const project = event.target.closest('#side .srow[data-key^="project:"], #view .m-row[data-open-proj]');
  if (project) {
    const anchor = project.querySelector('.srow-open, .m-row-t');
    const name = anchor?.textContent.trim();
    return openHubContextMenu(event, anchor, [
      {heading:name}, {label:'프로젝트 열기',icon:ICO.folder,onClick:()=>anchor.click()},
      rowFavoriteAction(project),
      {label:'프로젝트 이름 복사',icon:ICO.copy,onClick:()=>copyText(name)},
    ]);
  }
  const row = event.target.closest(sessionRowSelector);
  if (!row) return;
  const {kind,keyId,term,con,sid,cwd,name,key}=sessionRowInfo(row);
  const calls = term ? calledSessions(term.id) : [];
  const caller = term?.calledByTermId;
  const anchor = row.querySelector('.srow-open, button.m-row-t, button') || row;
  openHubContextMenu(event, anchor, [
    name ? { heading: name } : null,
    anchor.matches('.srow-open, .m-row-t') ? {label:'열기',icon:ICO.eye,onClick:()=>anchor.click()} : null,
    caller ? {label:`호출한 세션 · t:${caller}`, icon:ICO.eye, onClick:()=>openCallTerm(caller)} : null,
    calls.length ? {label:`호출 목록 (${calls.length})`, icon:ICO.layers, onClick:()=>openCalledSessions(calls)} : null,
    term?.linkedTerm ? {label:'실행 터미널 열기 t:'+term.linkedTerm.id,icon:ICO.terminal,onClick:()=>{const p=state.terms.find(t=>t.id===term.linkedTerm.id&&t.startedAt===term.linkedTerm.startedAt&&t.sessionId===term.sessionId&&t.exited===null&&t.pid>0);if(p)select({kind:'term',id:p.id},'chat');}} : null,
    { divider: true },
    (term && !term.operator) || kind === 'recent' ? {label:'이름 변경',icon:ICO.edit,onClick:()=>renameSessionItem({...(term?{termId:keyId}:{sessionId:sid}),currentTitle:name})} : null,
    rowFavoriteAction(row),
    row.querySelector('[data-side-group]') ? {label:'그룹 지정…',icon:ICO.folder,onClick:()=>openSessionGroupAssignMenu(anchor,key)} : null,
    completionReadAction(term),
    term?.queuedChatCount ? { label: '메시지 전송 대기열', icon: ICO.list, onClick: () => openChatQueue(term.id) } : null,
    { divider: true },
    (term || (kind === 'recent' && sid)) && window.openSessionShareDrawer ? {label:'현재 세션 공유',icon:ICO.share||ICO.external,onClick:()=>window.openSessionShareDrawer(term?`term:${term.id}`:`recent:${sid}`)} : null,
    cwd && !IS_REMOTE ? {label:'세션 위치 열기',icon:ICO.folder,onClick:()=>api('/api/fs/open-dir',{method:'POST',requireOk:true,body:{path:cwd}}).catch(er=>toast(er.message,4000,'danger'))} : cwd ? {label:'작업 폴더 복사',icon:ICO.folder,onClick:()=>copyText(cwd)} : null,
    sid ? { label: `세션 ID 복사 (${sid.slice(0, 8)})`, icon: ICO.copy, onClick: () => copyText(sid) } : null,
    term || con ? { label: `${term ? '터미널' : '콘솔'} ID 복사 (${term ? `t:${term.id}` : `c:${con.id}`})`, icon: ICO.copy,
      onClick: () => copyText(term ? `t:${term.id}` : `c:${con.id}`) } : null,
    name ? { label: '세션 명칭 복사', icon: ICO.copy, onClick: () => copyText(name) } : null,
    { divider: true },
    canOfferHibernation(term) ? { label: '세션 절전…', onClick: () => requestTermHibernation(term) } : null,
    term && !term.operator && term.exited === null ? { label: '터미널 종료…', icon: ICO.x || ICO.trash, tone: 'danger', onClick: () => confirmAndCloseTerm(term.id, { triggerBtn: anchor }) } : null,
    kind === 'recent' && sid && !IS_REMOTE && typeof hideRecentRecord === 'function' ? { label: '기록 삭제…', icon: ICO.trash, tone: 'danger', onClick: () => hideRecentRecord(sid, anchor) } : null,
  ]);
});

$('#side')?.addEventListener('contextmenu', (e) => {
  const section = e.target.closest('.snav-apps-row, [data-side-favs] .ssec-hd');
  if (section) {
    const title = section.querySelector('[data-key]');
    const fold = section.querySelector('button.ssec-fold');
    const see = section.querySelector('.side-see:not([hidden])');
    return openHubContextMenu(e, fold || title, [
      { label: section.matches('.snav-apps-row') ? '앱 목록 열기' : '즐겨찾기 열기', onClick: () => title.click() },
      see ? { label: see.textContent, onClick: () => see.click() } : null,
      fold ? { label: fold.getAttribute('aria-expanded') === 'true' ? '목록 접기' : '목록 펼치기', onClick: () => fold.click() } : null,
    ]);
  }
  const header = e.target.closest('[data-sgrp-drag]');
  const button = header?.querySelector('[data-sgrp-new]');
  if (!button) return;
  const id = button.dataset.sgrpNew;
  openHubContextMenu(e, button, [
    { label: '그룹에서 새 세션 열기', icon: ICO.plus, onClick: () => openNewSessionInGroup(id) },
    { label: '그룹 위키', icon: ICO.edit, onClick: () => openGroupWiki(id) }, { divider: true },
    groupMuteAction(id),
    { label: '그룹 관리…', icon: ICO.settings, onClick: () => openSessionGroupModal(id) }, { divider: true },
    { label: '그룹 숨기기', tone: 'danger', onClick: async () => {
      if (await setSessionGroupHidden(id, true)) $('#side [data-session-menu]')?.focus({ preventScroll: true });
    } },
  ]);
});

$('#side')?.addEventListener('change', e => {
  if (e.target.matches('[data-session-agent]')) chooseSessionAgent(e.target.value);
});

$('#side')?.addEventListener('click', async (e) => {
  if (e.target.closest('[data-sort-favs]')) return showFavoriteOrder();
  if (e.target.closest('[data-see-favs]')) {
    localStorage.setItem('hub.side.allFavs', localStorage.getItem('hub.side.allFavs') === '1' ? '0' : '1');
    renderSide();
    return $('#side [data-see-favs]')?.focus({ preventScroll: true });
  }
  const actions = e.target.closest('[data-side-actions]');
  if (actions) {
    e.stopPropagation();
    const row = actions.closest('.srow');
    const sleep = row.querySelector('[data-term-hibernate]');
    const close = row.querySelector('[data-close-term]');
    const hide = row.querySelector('[data-hide-record]');
    return openMoreMenu(actions, [
      {heading:row.querySelector('.srow-t').textContent},
      completionReadAction(sessionRowInfo(row).term),
      sleep && {label:'세션 절전…',onClick:()=>sleep.click()},
      {label:'그룹 지정…',icon:ICO.folder,onClick:()=>openSessionGroupAssignMenu(actions,row.dataset.key)},
      {divider:true},
      close && {label:close.title,icon:ICO.trash,tone:'danger',onClick:()=>confirmAndCloseTerm(close.dataset.closeTerm,{triggerBtn:actions})},
      hide && {label:hide.title,icon:ICO.trash,tone:'danger',onClick:()=>hideRecentRecord(hide.dataset.hideRecord,actions)},
    ]);
  }
  const more = e.target.closest('[data-session-menu]');
  if (more) {
    e.stopPropagation();
    const hiddenGroups = getSessionGroupsData().groups.filter(g => g.hidden).length;
    const calls = calledSessions();
    return openMoreMenu(more, [
      calls.length > 0 && {label:`호출된 세션 (${calls.length})`, icon:ICO.layers, onClick:()=>openCalledSessions(calls)},
      state.unreadTerms.size > 0 && {label:`완료 ${state.unreadTerms.size}건 모두 읽음 처리`, icon:ICO.check, onClick:markCompletedSessionsSeen},
      state.unreadTerms.size > 0 && {divider:true},
      {label:'일반 세션 그룹 관리' + (hiddenGroups ? ` · 숨김 ${hiddenGroups}` : ''), icon:ICO.folder, onClick:()=>openSessionGroupModal()},
      {label:'프로젝트별 묶기', checked:!!state.termGroupByProject, icon:ICO.layers, onClick:()=>{
        state.termGroupByProject = !state.termGroupByProject;
        try { localStorage.setItem('ach-term-group', state.termGroupByProject ? '1' : '0'); } catch {}
        renderSide();
      }},
      state.recentFilter !== 'live' && {label:'분기 묶기', checked:!!groupBranches, icon:ICO.branch, onClick:()=>{
        groupBranches = !groupBranches;
        try { localStorage.setItem('ach-side-branches', groupBranches ? '1' : '0'); } catch {}
        renderSide();
        return refreshRecent();
      }},
      {divider:true},
      {label:'최근 활동순으로 정렬', icon:SIDE_ORDER_ICO, onClick:sortSidebarByActivity},
      {label:'세션 새로고침', icon:ICO.refresh, onClick:()=>sessionRefresh.run(true)},
      state.terms.some(t => (termStateOf(t) === 'exited' && !t.hibernation) || canOfferDormantCleanup(t)) &&
        {label:'터미널 정리', icon:ICO.trash, onClick:()=>openTerminalCleanup()},
    ]);
  }
  const hibernate = e.target.closest('[data-term-hibernate]');
  if (hibernate) {
    e.stopPropagation();
    return requestTermHibernation(state.terms.find(t => String(t.id) === hibernate.dataset.termHibernate));
  }
  const note = e.target.closest('[data-sgrp-note]');
  if (note) return openGroupWiki(note.dataset.sgrpNote);
  const groupNew = e.target.closest('[data-sgrp-new]');
  if (groupNew) {
    e.stopPropagation();
    return openNewSessionInGroup(groupNew.dataset.sgrpNew);
  }
  const grpBtn = e.target.closest('[data-side-group]');
  if (grpBtn) {
    e.stopPropagation();
    const row = grpBtn.closest('[data-key]');
    if (row) openSessionGroupAssignMenu(grpBtn, row.dataset.key);
    return;
  }
  if (e.target.closest('[data-open-sgrp-mgr]')) {
    e.stopPropagation();
    return openSessionGroupModal();
  }
  const rename = e.target.closest('[data-side-rename]');
  if (rename) return renameSidebarItem(rename.closest('[data-key]'));
  const fold = e.target.closest('[data-sec-fold]');
  if (fold) { e.stopPropagation(); const s = $('#side'); if (s) s._lastSig = null; return toggleSideFold(fold.dataset.secFold); }
  const original = e.target.closest('[data-branch-original]');
  if (original) {
    e.stopPropagation();
    const id = original.dataset.branchOriginal;
    const term = state.terms.find(t => t.sessionId === id && t.exited === null);
    return select(term ? { kind: 'term', id: term.id } : { kind: 'recent', id }, 'chat');
  }
  if (e.target.closest('[data-toggle-proj-terms]')) {
    e.stopPropagation();
    state.showProjectTerms = !state.showProjectTerms;
    try { localStorage.setItem('ach-show-proj-terms', state.showProjectTerms ? '1' : '0'); } catch {}
    return renderSide();
  }
  const closeTerm = e.target.closest('[data-close-term]');
  if (closeTerm) {
    e.stopPropagation();
    await confirmAndCloseTerm(closeTerm.dataset.closeTerm, { triggerBtn: closeTerm });
    return;
  }
  const remove = e.target.closest('[data-hide-record]');
  if (remove) { e.stopPropagation(); return hideRecentRecord(remove.dataset.hideRecord, remove); }
  if (e.target.closest('[data-more-history]')) {
    e.stopPropagation();
    const side = $('#side');
    side._allHistory = !side._allHistory;
    renderSide();
    $('[data-more-history]', side)?.focus({preventScroll:true});
    return;
  }
  if (e.target.closest('[data-open-archive]')) { e.stopPropagation(); return window.openArchivedSessions?.(); }
  if (e.target.closest('[data-hopen-new]')) { e.stopPropagation(); return openNewTermDrawer(); }
  if (e.target.closest('[data-side-new-project]')) { e.stopPropagation(); return typeof projectForm === 'function' ? projectForm() : select({ kind: 'projects' }); }
  const tfBtn = e.target.closest('[data-tfilt]');
  if (tfBtn) {
    e.stopPropagation();
    state.termFilter = tfBtn.dataset.tfilt;
    renderSide();
    if (state.sel.kind === 'terms') paintTermsBody();
    return;
  }
  if (e.target.closest('[data-stale-clean]')) return openStaleCleanup();
  const staleFoldBtn = e.target.closest('[data-stale-fold]');
  if (staleFoldBtn) {
    e.stopPropagation();
    state.sideStaleOpen = !state.sideStaleOpen;
    renderSide();
    return;
  }
  const sfBtn = e.target.closest('[data-sfilt]');
  if (sfBtn) {
    e.stopPropagation();
    setSessionStatusFilter(sfBtn.dataset.sfilt);
    return;
  }
  const rfBtn = e.target.closest('[data-rfilt]');
  if (rfBtn) {
    e.stopPropagation();
    state.recentFilter = rfBtn.dataset.rfilt;
    window.ChatProgress?.filterChanged();
    try { localStorage.setItem('ach-session-filter', state.recentFilter); } catch {}
    renderSide();
    if (state.recentFilter !== 'live') void refreshRecent();
    return;
  }
  const star = e.target.closest('[data-fav]');
  if (star) {
    e.stopPropagation();
    const key = star.dataset.fav;
    const keys = star.dataset.favKeys ? star.dataset.favKeys.split(',').filter(Boolean) : [key];
    const on = !keys.some((k) => (state.favs || new Set()).has(k));
    api('/api/favorites', { method: 'POST', body: on ? { key, on: true } : { key, keys, on: false } })
      .then((r) => {
        if (!r.favs) return;
        state.favs = new Set(r.favs);
        renderSide();
        if (on && state.favs.has(key)) window.hubMotion?.burst(document.querySelector(`#side .fav.on[data-fav="${CSS.escape(key)}"]`), true);
      })
      .catch((er) => toast(er.message, 5000, 'danger'));
    return;
  }
  const it = e.target.closest('[data-key]');
  if (!it) return;
  const k = it.dataset.key;
  if (k === 'home') return select({ kind: 'home' });
  if (k === 'cmdk') return openCommandPalette();
  if (k === 'file-search') return openHubFileSearch();
  if (k === 'search') return select({ kind: 'search' });
  if (k === 'system') return select({ kind: state.sysTab });
  if (k === 'calendar') return select({ kind: 'calendar' });
  if (k === 'schedules') return select({ kind: 'schedules' });
  if (k === 'apps') return select({ kind: 'apps' });
  if (k === 'terms') { state.termsTab = 'active'; return select({ kind: 'terms' }); }
  if (k === 'terms-recent') { state.termsTab = 'recent'; return select({ kind: 'terms' }); }
  if (k === 'terms-favs') { state.termsTab = 'favs'; return select({ kind: 'terms' }); }
  if (k === 'projects') return select({ kind: 'projects' });
  if (k.startsWith('project:')) return typeof openProject === 'function' ? openProject(k.slice(8)) : select({ kind: 'projects', id: k.slice(8) });
  const i = k.indexOf(':');
  // A history link can highlight a terminal without having opened its live view.
  const linked = ['recent', 'structured', 'gemini'].includes(state.sel.kind) && /^(term|console):/.test(k);
  if (i > 0 && (linked || !it.classList.contains('sel') || !e.target.closest('.srow-open'))) {
    select({ kind: k.slice(0, i), id: k.slice(i + 1) });
  }
});

function renameSidebarItem(item) {
  const k = item?.dataset.key || '';
  if (k.startsWith('term:')) {
    const tid = k.slice(5);
    const t = (state.terms || []).find((x) => String(x.id) === tid);
    if (!t || t.operator) return;
    renameSessionItem({ termId: tid, currentTitle: termLabel(t) });
  } else if (k.startsWith('recent:')) {
    const sid = k.slice(7);
    const r = recentSession(sid);
    const lt = (state.terms || []).find((x) => x.sessionId === sid);
    const cur = r ? sessionLabel(r) : (lt ? termLabel(lt) : sid.slice(0, 8));
    renameSessionItem({ sessionId: sid, currentTitle: cur });
  }
}
$('#side')?.addEventListener('dblclick', (e) => {
  const button = e.target.closest('button');
  if ((button && !button.matches('.srow-open')) || e.target.closest('[data-fav]')) return;
  renameSidebarItem(e.target.closest('[data-key]'));
});

// ---------- Sidebar Pointer Drag & Drop (Works reliably on buttons & WebView2!) ----------
(() => {
  const side = $('#side');
  if (!side) return;
  let candidate = null;
  let ghostEl = null;
  let ghostWidth = 0, ghostHeight = 0;
  let lastDropMark = null;
  let lastDropPos = '';
  let lastIntoBlock = null;
  let chatDropHost = null;
  let suppressClickUntil = 0;

  const clearDropVisuals = () => {
    chatDropHost?.classList.remove('is-session-drop-target');
    chatDropHost = null;
    if (lastDropMark) {
      lastDropMark.classList.remove('drop-before', 'drop-after', 'drop-grp-before', 'drop-grp-after');
      lastDropMark = null;
    }
    if (lastIntoBlock) {
      lastIntoBlock.classList.remove('drop-into');
      lastIntoBlock = null;
    }
    lastDropPos = '';
  };
  const chatTarget = (hit, payload) => {
    if (!payload?.reference) return null;
    const host = hit?.closest('.chat-comp-host') || hit?.closest('.chat-shell')?.querySelector('.chat-comp-host');
    return host?._addSessionReference ? host : null;
  };

  const cleanupDrag = () => {
    side.querySelectorAll('.is-dragging').forEach((el) => el.classList.remove('is-dragging'));
    clearDropVisuals();
    if (ghostEl) { ghostEl.remove(); ghostEl = null; }
    document.body.classList.remove('is-side-dragging');
    candidate = null;
    sideDragPayload = null;
    isSideDragging = false;
    if (pendingSideRender) {
      pendingSideRender = false;
      renderSide();
    }
  };

  // Swallow the synthetic click emitted right after a completed drag
  side.addEventListener('click', (e) => {
    if (Date.now() < suppressClickUntil) {
      e.preventDefault();
      e.stopImmediatePropagation();
    }
  }, true);

  side.addEventListener('pointerdown', (e) => {
    if (sideSortPending) return;
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    if (e.target.closest('[data-sgrp-note], [data-sgrp-new], [data-sec-fold], [data-fav], [data-side-group], [data-hide-record], [data-close-term], [data-term-hibernate], [data-side-actions], input, select, textarea')) return;

    const grpHd = e.target.closest('.sgrp-hd[data-sgrp-drag]');
    if (grpHd) {
      const gid = grpHd.dataset.sgrpDrag;
      if (!gid) return;
      candidate = {
        type: 'group',
        groupId: gid,
        sourceEl: grpHd.closest('.sgrp-block'),
        label: grpHd.querySelector('.sgrp-name')?.textContent?.trim() || '그룹',
        startX: e.clientX,
        startY: e.clientY,
      };
      return;
    }

    const row = e.target.closest('[data-side-favs] .srow, .srow[data-key^="term:"], .srow[data-key^="recent:"], .srow[data-key^="console:"]');
    if (!row) return;
    const dataKey = row.dataset.key || '';
    const keys = sessionKeysForSidebarKey(dataKey);
    const primaryKey = row.dataset.srowPkey || keys[0] || '';
    const sortable = row.matches('.side-history .srow[data-srow-drag]') && !!primaryKey;
    const con = dataKey.startsWith('console:') && state.consoles.find(c => `console:${c.id}` === dataKey);
    const sessionId = keys.find(key => key.startsWith('sid:'))?.slice(4) || (con && sessionOfConsole(con)?.sessionId);
    const reference = sessionId ? { sessionId } : dataKey.startsWith('term:') ? { termId: dataKey.slice(5) } : null;
    const favorite = row.closest('[data-side-favs]') && row.querySelector('[data-fav]')?.dataset.fav;
    if (!sortable && !reference && !favorite) return;
    candidate = {
      type: 'session',
      dataKey,
      keys,
      primaryKey,
      sortable, favorite,
      reference,
      sourceBucket: row.dataset.srowBucket || '_ungrouped',
      sourceEl: row,
      label: row.querySelector('.srow-t')?.textContent?.trim() || '세션',
      startX: e.clientX,
      startY: e.clientY,
    };
  });

  window.addEventListener('pointermove', (e) => {
    if (!candidate) return;
    if (!sideDragPayload) {
      if (Math.hypot(e.clientX - candidate.startX, e.clientY - candidate.startY) < 6) return;
      sideDragPayload = candidate;
      isSideDragging = true;
      candidate.sourceEl?.classList.add('is-dragging');
      document.body.classList.add('is-side-dragging');
      ghostEl = document.createElement('div');
      ghostEl.className = 'side-drag-ghost';
      ghostEl.innerHTML = candidate.type === 'group' ? ICO.folder : ICO.chat;
      ghostEl.append(document.createTextNode(' ' + candidate.label));
      document.body.appendChild(ghostEl);
      ({ width: ghostWidth, height: ghostHeight } = ghostEl.getBoundingClientRect());
    }

    if (ghostEl) {
      const x = Math.max(0, Math.min(e.clientX + 14, window.innerWidth - ghostWidth - 4));
      const y = Math.max(0, Math.min(e.clientY + 12, window.innerHeight - ghostHeight - 4));
      window.hubStyleFx?.trail?.(ghostEl,e);
      ghostEl.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0)`;
    }

    // Auto-scroll #side near top/bottom edges while dragging
    const sideRect = side.getBoundingClientRect();
    if (e.clientX >= sideRect.left && e.clientX <= sideRect.right) {
      if (e.clientY < sideRect.top + 36) side.scrollTop -= 12;
      else if (e.clientY > sideRect.bottom - 36) side.scrollTop += 12;
    }

    const hit = document.elementFromPoint(e.clientX, e.clientY);
    const chat = chatTarget(hit, sideDragPayload);
    if (chat) {
      if (chat !== chatDropHost) {
        clearDropVisuals();
        chatDropHost = chat;
        chat.classList.add('is-session-drop-target');
      }
      return;
    }
    if (chatDropHost) clearDropVisuals();
    if (!hit || !side.contains(hit)) {
      clearDropVisuals();
      return;
    }

    if (sideDragPayload.type === 'group') {
      const blk = hit.closest('.sgrp-block[data-sgrp-id]');
      const gid = blk?.dataset.sgrpId || '';
      if (!blk || !gid || gid === '_ungrouped' || gid === sideDragPayload.groupId) {
        clearDropVisuals();
        return;
      }
      const rect = blk.getBoundingClientRect();
      const pos = (e.clientY - rect.top) < rect.height / 2 ? 'before' : 'after';
      if (lastDropMark !== blk || lastDropPos !== pos) {
        clearDropVisuals();
        blk.classList.add(pos === 'before' ? 'drop-grp-before' : 'drop-grp-after');
        lastDropMark = blk;
        lastDropPos = pos;
      }
      return;
    }

    if (!sideDragPayload.sortable && !sideDragPayload.favorite) return;
    const targetRow = hit.closest(sideDragPayload.favorite ? '[data-side-favs] .srow' : '.side-history .srow[data-srow-drag]');
    if (sideDragPayload.favorite && (!targetRow || targetRow===sideDragPayload.sourceEl)) return clearDropVisuals();
    if (targetRow && targetRow.dataset.key !== sideDragPayload.dataKey && targetRow.dataset.srowBucket !== '_project') {
      const rect = targetRow.getBoundingClientRect();
      const pos = (e.clientY - rect.top) < rect.height / 2 ? 'before' : 'after';
      const group = targetRow.closest('.sgrp-block[data-sgrp-id]');
      const parentBlk = group?.dataset.sgrpId === sideDragPayload.sourceBucket ? null : group;
      if (lastDropMark !== targetRow || lastDropPos !== pos || lastIntoBlock !== parentBlk) {
        clearDropVisuals();
        targetRow.classList.add(pos === 'before' ? 'drop-before' : 'drop-after');
        if (parentBlk) {
          parentBlk.classList.add('drop-into');
          lastIntoBlock = parentBlk;
        }
        lastDropMark = targetRow;
        lastDropPos = pos;
      }
      return;
    }

    const blk = hit.closest('.sgrp-block[data-sgrp-id]');
    if (blk && blk.dataset.sgrpId) {
      if (lastIntoBlock !== blk || lastDropMark) {
        clearDropVisuals();
        blk.classList.add('drop-into');
        lastIntoBlock = blk;
      }
      return;
    }
    clearDropVisuals();
  });

  const handleDrop = async event => {
    if (!candidate) return;
    if (!sideDragPayload) { candidate = null; return; }
    const payload = sideDragPayload;
    const chat = chatTarget(document.elementFromPoint(event.clientX, event.clientY), payload);
    const dropMark = lastDropMark;
    const dropPos = lastDropPos;
    const intoBlk = lastIntoBlock;
    suppressClickUntil = Date.now() + 280;
    cleanupDrag();
    if (chat) return chat._addSessionReference(payload.reference);
    if (payload.favorite) return dropFavorite(payload.favorite,dropMark?.querySelector('[data-fav]')?.dataset.fav,dropPos);

    if (payload.type === 'group') {
      const targetGid = dropMark?.dataset?.sgrpId;
      if (!targetGid || targetGid === '_ungrouped' || targetGid === payload.groupId) return;
      const ids = getSessionGroupsData().groups.map((g) => g.id).filter((id) => id !== payload.groupId);
      let idx = ids.indexOf(targetGid);
      if (idx < 0) return;
      if (dropPos === 'after') idx += 1;
      ids.splice(idx, 0, payload.groupId);
      try {
        await mutateSessionGroups({ action: 'reorder-groups', order: ids });
        window.hubStyleFx?.feedback?.(side.querySelector(`.sgrp-block[data-sgrp-id="${CSS.escape(payload.groupId)}"]`),'landing');
      } catch (er) { toast(er.message, 4000, 'danger'); }
      return;
    }

    const collectBucketKeys = (bucket) => {
      const out = [];
      const keySet = new Set(payload.keys);
      side.querySelectorAll(`.side-history .srow[data-srow-bucket="${CSS.escape(bucket)}"]`).forEach((el) => {
        const pk = el.dataset.srowPkey;
        if (pk && !keySet.has(pk) && !out.includes(pk)) out.push(pk);
      });
      return out;
    };

    if (dropMark && dropMark.matches('.srow[data-srow-pkey]')) {
      const targetBucket = dropMark.dataset.srowBucket || '_ungrouped';
      const targetPkey = dropMark.dataset.srowPkey || '';
      if (targetBucket === '_project' || !targetPkey) return;
      const order = collectBucketKeys(targetBucket);
      const idx = order.indexOf(targetPkey);
      if (idx < 0) order.push(payload.primaryKey);
      else order.splice(dropPos === 'after' ? idx + 1 : idx, 0, payload.primaryKey);
      const changedGroup = targetBucket !== payload.sourceBucket;
      const reqBody = {
        action: 'move-session',
        keys: payload.keys,
        order,
        ...(changedGroup
          ? { groupId: targetBucket === '_ungrouped' ? '' : targetBucket }
          : { bucket: targetBucket }),
      };
      try {
        await mutateSessionGroups(reqBody);
        window.hubStyleFx?.feedback?.(side.querySelector(`[data-srow-pkey="${CSS.escape(payload.primaryKey)}"]`),'landing');
        if (changedGroup) {
          const grp = getSessionGroupsData().groups.find((g) => g.id === targetBucket);
          toast(grp ? `“${grp.name}” 그룹으로 이동했습니다` : '미분류로 이동했습니다');
        }
      } catch (er) { toast(er.message, 4000, 'danger'); }
      return;
    }

    if (intoBlk && intoBlk.dataset.sgrpId) {
      const targetBucket = intoBlk.dataset.sgrpId;
      const order = [payload.primaryKey, ...collectBucketKeys(targetBucket)];
      const changedGroup = targetBucket !== payload.sourceBucket;
      try {
        await mutateSessionGroups({
          action: 'move-session',
          keys: payload.keys,
          groupId: targetBucket === '_ungrouped' ? '' : targetBucket,
          order,
        });
        window.hubStyleFx?.feedback?.(side.querySelector(`[data-srow-pkey="${CSS.escape(payload.primaryKey)}"]`),'landing');
        if (changedGroup) {
          const grp = getSessionGroupsData().groups.find((g) => g.id === targetBucket);
          toast(grp ? `“${grp.name}” 그룹으로 이동했습니다` : '미분류로 이동했습니다');
        }
      } catch (er) { toast(er.message, 4000, 'danger'); }
    }
  };

  window.addEventListener('pointerup', handleDrop);
  window.addEventListener('pointercancel', cleanupDrag);
})();

function sharedTermHistory(t) {
  return t.startupBlock === 'conversation-lock' || !!t.sessionId && (state.terms || []).some(other =>
    String(other.id) !== String(t.id) && other.exited === null && other.sessionId === t.sessionId);
}
function closedHistoryId(t) {
  if (sharedTermHistory(t)) return '';
  return ['claude', 'codex', 'agy'].includes(t.agent) && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(t.sessionId || '') ? t.sessionId : '';
}
async function confirmAndCloseTerm(termId, { triggerBtn = null, onClosed = null } = {}) {
  const tid = String(termId || '');
  const t = (state.terms || []).find((x) => String(x.id) === tid);
  if (!t || t.operator) return;
  const lbl = termLabel(t), historyId = closedHistoryId(t);
  const historyNote = historyId ? '연결된 CLI 대화 기록도 삭제됩니다. 삭제한 기록은 복구할 수 없습니다.'
    : sharedTermHistory(t) ? '다른 창에서 사용 중인 대화입니다. 이 터미널만 닫고 원본 대화는 유지합니다.'
    : t.sessionId ? '연결된 대화 기록은 유지됩니다.' : '연결된 대화 기록이 없어 터미널만 닫습니다.';

  const doClose = async ({ killChildren = true, killPids = null, gracefulAgy = false } = {}) => {
    if (triggerBtn) triggerBtn.disabled = true;
    try {
      const result = await api('/api/term/close', {
        method: 'POST', requireOk: true,
        body: { id: t.id, startedAt: t.startedAt, killChildren, ...(t.agent==='codex' && !t.sessionId && t.exited===null ? {expectedSessionId:null} : {}), ...(gracefulAgy ? {gracefulAgy,expectedSessionId:t.sessionId} : historyId ? { deleteSessionId: historyId } : {}), ...(Array.isArray(killPids) ? { killPids } : {}) },
      });
      if (state.sel.kind === 'term' && String(state.sel.id) === tid) select({ kind: 'home' });
      await Promise.all([refreshOverview(), typeof refreshRecent === 'function' ? refreshRecent(true) : Promise.resolve()]);
      if (typeof onClosed === 'function') onClosed();
      if (result.historyError) toast(result.historyError, 5000, 'danger');
      else if (result.deletedSessionId) toast('터미널과 연결된 대화 기록을 삭제했습니다.');
      else toast(t.exited === null ? `세션을 종료했습니다: ${lbl}` : `목록에서 제거했습니다: ${lbl}`);
    } catch (er) {
      if (triggerBtn) triggerBtn.disabled = false;
      toast(er.message, 4000, 'danger');
    }
  };

  if (t.startupBlock === 'conversation-lock') {
    if (!await confirmHubMessage(`“${lbl}” · t:${tid}\n${historyNote}`)) return;
    return doClose({ killChildren: false });
  }
  if (t.exited !== null) {
    if (historyId && !await confirmHubMessage(`“${lbl}” · t:${tid}\n${historyNote}`)) return;
    return doClose({ killChildren: false });
  }

  if (triggerBtn) triggerBtn.disabled = true;
  let info;
  try {
    const query = new URLSearchParams({ id: t.id });
    if (t.startedAt != null) query.set('startedAt', t.startedAt);
    info = await api('/api/term/children?' + query, { requireOk: true });
    if (!info?.ok || !Array.isArray(info.groups)) throw new Error('하위 작업 상태를 다시 확인하세요.');
  } catch (error) {
    toast(error.message || '하위 작업을 확인할 수 없어 세션을 유지했습니다.', 5000, 'danger');
    return;
  } finally { if (triggerBtn) triggerBtn.disabled = false; }
  const groups = info.groups;
  const fmtRam = (b) => {
    const n = Number(b || 0);
    if (n >= 1024 * 1024 * 1024) return `${(n / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    return `${Math.max(1, Math.round(n / (1024 * 1024)))} MB`;
  };
  if (info.protected && (info.children?.length || info.childCount || groups.length || info.partial)) {
    const lines = groups.map(g => `${g.name} · ${g.count}개 · ${fmtRam(g.ramBytes)}`);
    if (info.partial || !lines.length) lines.push('일부 프로세스 정보를 확인할 수 없습니다.');
    const fresh = !remoteHubReads && info.freshCodex === true && !info.partial &&
      t.agent === 'codex' && t.lastInputAt === 0 && !t.sessionId && !t.turnActive && !t.queuedChatCount && !t.needsInput;
    if (fresh) lines.push(historyNote, 'Codex에 /exit를 보냅니다. 하위 프로세스는 강제 종료하지 않습니다.');
    const agy=!remoteHubReads && t.agent==='agy' && t.sessionId && t.status==='idle' && !t.turnActive && !t.needsInput && !t.queuedChatCount &&
      !info.partial && groups.length===1 && groups[0].name==='node' && groups[0].count===1;
    if (agy) lines.push('대화 기록은 유지됩니다. 연결된 도구를 확인한 뒤 AGY에 정상 종료를 요청합니다.');
    const allowed = fresh || !!agy;
    if (await confirmHubAction({title:allowed?'세션을 종료하시겠습니까?':'실행 중인 작업이 있어 세션을 유지했습니다',target:lbl,
      detail:lines.join('\n'),action:allowed?'세션 종료':'닫기',infoOnly:!allowed}) && allowed) return doClose({killChildren:false,gracefulAgy:!!agy});
    return;
  }
  if (!groups.length) {
    if (!await confirmHubMessage(`“${lbl}” 세션을 종료할까요?\n${historyNote}`)) return;
    return doClose({ killChildren: false });
  }
  const totalCount = groups.reduce((s, g) => s + Number(g.count || 0), 0);
  const totalBytes = groups.reduce((s, g) => s + Number(g.ramBytes || 0), 0);

  const d = document.createElement('dialog');
  d.className = 'pj-dialog';
  d.style.width = 'min(540px, 94vw)';
  d.setAttribute('aria-label', '세션 종료 및 백그라운드 프로세스 확인');
  d.innerHTML = `<form style="display:flex;flex-direction:column;gap:10px">
    <div class="dlg-head">
      <h3>세션 종료 · ${esc(lbl)}</h3>
      <button type="button" class="ghost icon-btn btn-sm" data-tc-cancel aria-label="닫기">${ICO.close}</button>
    </div>
    <div class="ums" style="margin:0">이 세션에서 실행 중인 하위/백그라운드 프로세스 <b>${totalCount}개 (${fmtRam(totalBytes)})</b>가 감지되었습니다. 함께 종료할 항목을 선택하세요.</div>
    <p class="ums">${historyNote}</p>
    <div style="display:flex;flex-direction:column;gap:6px;max-height:42vh;overflow:auto;padding:8px;border:1px solid var(--line);border-radius:var(--radius-md);background:var(--panel2)">
      ${groups.map((g, idx) => `<label style="display:flex;align-items:flex-start;gap:8px;cursor:pointer;padding:4px 2px">
        <input type="checkbox" name="grp" value="${idx}" checked style="margin-top:3px">
        <div style="min-width:0;flex:1">
          <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center">
            <b>${esc(g.name)}</b>
            <span class="badge">${g.count}개</span>
            <span class="badge c">${fmtRam(g.ramBytes)}</span>
          </div>
          ${g.sampleCmd ? `<div class="ums mono" style="margin:2px 0 0;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis" title="${esc(g.sampleCmd)}">${esc(g.sampleCmd)}</div>` : ''}
        </div>
      </label>`).join('')}
    </div>
    <div class="dlg-foot">
      <button type="button" data-tc-cancel>취소</button>
      <button type="button" data-tc-keep>${historyId ? '백그라운드 유지 후 종료' : '백그라운드 유지 · 터미널만 닫기'}</button>
      <button type="submit" class="danger primary">선택 프로세스와 함께 종료</button>
    </div>
  </form>`;
  document.body.append(d);
  d.onclose = () => d.remove();
  d.querySelectorAll('[data-tc-cancel]').forEach((b) => { b.onclick = () => d.close(); });
  d.querySelector('[data-tc-keep]').onclick = async () => {
    d.close();
    await doClose({ killChildren: false });
  };
  d.querySelector('form').onsubmit = async (ev) => {
    ev.preventDefault();
    const checkedIdx = [...d.querySelectorAll('input[name=grp]:checked')].map((el) => Number(el.value));
    const killPids = checkedIdx.flatMap((i) => groups[i]?.pids || []);
    d.close();
    await doClose({ killChildren: killPids.length > 0, killPids });
  };
  d.showModal();
}
window.confirmAndCloseTerm = confirmAndCloseTerm;
