// Hub cleanup plugin UI: rules and periods (editable), pending approvals with their content reports, trash, restore, run now.
'use strict';
(function () {
  if (document.getElementById('clStyle')) return;
  const st = document.createElement('style');
  st.id = 'clStyle';
  st.textContent = `
  .cl-tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; }
  .cl-tile { border: 1px solid var(--line); border-radius: var(--radius-lg, 12px); background: var(--panel); padding: 10px 12px; }
  .cl-tile b { display: block; font-size: 1.35rem; line-height: 1.2; }
  .cl-tile span { color: var(--muted); font-size: 12px; }
  .cl-tile.warn b { color: var(--warn); }
  .cl-pend { border: 1px solid var(--line); border-radius: 10px; padding: 8px 10px; margin-top: 8px; display: grid; gap: 6px; }
  .cl-pend.purge { border-color: color-mix(in srgb, var(--danger) 45%, var(--line)); }
  .cl-chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .cl-row { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
  .cl-md { font-size: 13px; max-height: 65vh; overflow: auto; }
  .cl-md table { border-collapse: collapse; margin: 6px 0 10px; width: 100%; }
  .cl-md th, .cl-md td { border-bottom: 1px solid var(--line); padding: 3px 8px; text-align: left; vertical-align: top; }
  .cl-md td.num, .cl-md th.num { text-align: right; white-space: nowrap; }
  .cl-md h1 { font-size: 1.05rem; margin: 4px 0 8px; } .cl-md h2 { font-size: .95rem; margin: 12px 0 4px; }
  .cl-md ul { margin: 4px 0 8px; padding-left: 18px; } .cl-md code { font-size: 12px; word-break: break-all; }
  .cl-trash-dir { margin-top: 6px; } .cl-trash-dir summary { cursor: pointer; }
  `;
  document.head.appendChild(st);
})();

// a small markdown renderer for the worker's reports: headings, tables, lists, `code`, **bold**
function clMarkdown(md) {
  const inline = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  const out = [];
  const lines = String(md || '').replace(/\r/g, '').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    if (/^\|/.test(l) && /^\|[-:| ]+\|$/.test(lines[i + 1] || '')) {
      const cells = (x) => x.replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((c) => c.trim().replace(/\\\|/g, '|'));
      const align = cells(lines[i + 1]).map((c) => (/:$/.test(c) ? ' class="num"' : ''));
      let h = `<table><tr>${cells(l).map((c, k) => `<th${align[k] || ''}>${inline(c)}</th>`).join('')}</tr>`;
      i += 2;
      for (; i < lines.length && /^\|/.test(lines[i]); i++) h += `<tr>${cells(lines[i]).map((c, k) => `<td${align[k] || ''}>${inline(c)}</td>`).join('')}</tr>`;
      i--; out.push(h + '</table>'); continue;
    }
    if (/^- /.test(l)) {
      let h = '<ul>';
      for (; i < lines.length && /^- /.test(lines[i]); i++) h += `<li>${inline(lines[i].slice(2))}</li>`;
      i--; out.push(h + '</ul>'); continue;
    }
    const m = /^(#{1,3}) (.*)$/.exec(l);
    if (m) { out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`); continue; }
    if (l.trim()) out.push(`<p>${inline(l)}</p>`);
  }
  return out.join('');
}

// NAS archive card: drives and their thresholds, NAS reachability, what has moved so far, plan / run / restore
function clArchiveCard(a, gb) {
  if (!a || !a.configured) return '';
  const s = a.status || {}, last = a.last;
  const drives = Object.entries(s.drives || {}).map(([d, v]) => {
    const low = v.free_gb < v.low_gb;
    return `<span class="badge${low ? ' warn' : ''}">${esc(d)}: ${esc(String(v.free_gb))} GB 남음 · ${esc(String(v.low_gb))} GB 미만이면 ${esc(String(v.target_gb))} GB까지 확보</span>`;
  }).join(' ');
  const lastLine = !last ? '아직 실행하지 않았습니다'
    : `${new Date(last.at).toLocaleString()} · ${last.dry ? `계획 ${last.units}개 폴더 ${gb(last.plan)}` : `${gb(last.moved)} 옮김 (파일 ${last.files}개)`}${last.failed ? ` · 실패 ${last.failed}건` : ''}${last.error ? ` · 오류: ${last.error}` : ''}`;
  return `<div class="rcard"><b>NAS 보관 (오래된 실험 데이터 → 델타 NAS)</b>
    <div class="cl-chips" style="margin-top:4px">${drives}</div>
    <div class="empty" style="padding:4px 0 0">${s.dest_ok ? 'NAS 연결됨' : '⚠ NAS에 연결되지 않음 (탐색기에서 NAS에 로그인해야 합니다)'} · ${esc(s.dest || '')}</div>
    <div class="empty" style="padding:0">지금까지 NAS로 옮긴 양: ${gb(s.archived_bytes || 0)} (파일 ${s.archived_files || 0}개) · ${a.steady ? `${esc(String(a.everyMin))}분마다 꾸준히 (다른 인터넷 사용이 ${esc(String(a.yieldMb))} MB/s를 넘으면 잠시 멈춤)` : `매일 ${esc(a.at || '-')} 확인 · ${a.auto ? '자동 실행' : '승인 후 실행'}`}${a.busy ? ' · 실행 중' : ''}</div>
    <div class="empty" style="padding:0">마지막: ${esc(lastLine)} ${last?.report ? `<button class="btn-sm" data-rep="${esc(last.report)}">보고서</button>` : ''}</div>
    <div class="cl-row" style="margin-top:6px"><button class="btn-sm" id="clArcPlan">무엇을 옮길지 보기</button><button class="btn-sm primary" id="clArcRun"${a.busy || !s.dest_ok ? ' disabled' : ''}>지금 실행</button>
      <span style="flex:1"></span><input id="clArcRestore" placeholder="K:\\work\\exp1" style="min-width:220px"><button class="btn-sm" id="clArcRestoreGo">NAS에서 되돌리기</button></div>
    <div class="empty" style="padding:0;font-size:12px">오래 손대지 않은 폴더부터 큰 데이터 파일만 옮깁니다. 코드·문서·작은 파일은 남기고, NAS 사본을 다시 읽어 같은지 확인한 파일만 로컬에서 지웁니다. 옮긴 폴더에는 _NAS보관.txt가 남습니다.</div></div>`;
}

const CL_RULE = { duplicates: '중복 파일', old_versions: '오래된 백업본', old_files: '오래된 파일', dirs: '캐시·임시 폴더' };
async function viewCleanup() {
  const gen = viewGen;
  setBar('<h2>🧹 정리</h2><span class="sp"></span><button class="btn-sm" id="clRun">지금 검사·정리</button>');
  const v = $('#view');
  v.innerHTML = '<div class="empty" style="padding:20px">불러오는 중…</div>';
  const [r, arc] = await Promise.all([api('/api/cleanup').catch((e) => ({ error: e.message })), api('/api/cleanup/archive').catch(() => null)]);
  if (gen !== viewGen) return;
  if (r.error && !r.trash) { v.innerHTML = `<div class="err" style="padding:16px">${esc(r.error)}</div>`; return; }
  const gb = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(2)} GB` : `${((b || 0) / 1e6).toFixed(1)} MB`);
  const last = r.last ? `${new Date(r.last.at).toLocaleString()} · 자동 ${r.last.safe?.count || 0}개 ${gb(r.last.safe?.bytes)} · 확인 ${r.last.confirm?.count || 0}개 ${gb(r.last.confirm?.bytes)}` : '아직 검사하지 않았습니다';
  const st = r.settings || { rules: [] };
  const num = (id, val) => `<input id="${id}" type="number" min="0" max="3650" value="${esc(String(val ?? ''))}" style="width:64px">`;
  const ruleRow = (x) => `<div class="crow" style="gap:6px"><span class="ct">${esc(x.name)} <span class="empty" style="padding:0;font-size:12px">(${esc(CL_RULE[x.type] || x.type)}${x.pattern ? ` ${esc(Array.isArray(x.pattern) ? x.pattern.join(', ') : x.pattern)}` : ''}${x.min_mb ? ` · ${esc(String(x.min_mb))} MB 이상` : ''} · ${x.level === 'safe' ? '자동' : '승인 후'})</span></span>
      ${x.days !== null ? `${num(`clRule${x.index}`, x.days)}<span class="empty" style="padding:0">일</span>` : '<span class="empty" style="padding:0;font-size:12px">기간 없음</span>'}</div>`;
  const sum = (stage) => (r.trash || []).filter((t) => t.stage === stage).reduce((a, t) => a + (t.bytes || 0), 0);
  const purgeN = r.pending.filter((p) => p.kind === 'cleanup-purge').length;
  const tile = (val, label, warn) => `<div class="cl-tile${warn ? ' warn' : ''}"><b>${esc(val)}</b><span>${esc(label)}</span></div>`;
  v.innerHTML = `<div class="rwrap">
    <div class="cl-tiles">
      ${tile(String(r.pending.length), purgeN ? `승인 대기 (완전삭제 ${purgeN})` : '승인 대기', r.pending.length > 0)}
      ${tile(gb(sum('stage1')), '복구 가능한 휴지통')}
      ${tile(gb(sum('stage2')), '삭제 대기 (승인 후 삭제)')}
      ${tile(r.last ? new Date(r.last.at).toLocaleDateString() : '-', r.schedule ? `마지막 검사 · 매주 ${['일', '월', '화', '수', '목', '금', '토'][r.schedule.weekday ?? 0]} ${r.schedule.at || '03:00'}` : '마지막 검사 · 정기 검사 꺼짐')}
    </div>
    <div class="rcard"><b>마지막 검사</b><div class="empty" style="padding:0">${esc(last)} · 일정: ${esc(r.schedule ? `요일 ${r.schedule.weekday ?? 0} ${r.schedule.at || '03:00'}` : '없음')}${r.main ? '' : ' · 보조 인스턴스(읽기 전용)'}</div>
      ${['safe', 'confirm'].filter((k) => r.last?.[k]?.reportMd).map((k) => `<button class="btn-sm" data-rep="${esc(r.last[k].reportMd)}">${k === 'safe' ? '자동 정리' : '승인 대상'} 내용 보고서</button>`).join(' ')}</div>
    <div class="rcard"><b>승인 대기</b>${r.pending.map((p) => `<div class="cl-pend${p.kind === 'cleanup-purge' ? ' purge' : ''}" data-kind="${esc(p.kind)}">
      <div><span class="badge${p.kind === 'cleanup-purge' ? ' warn' : ''}">${p.kind === 'cleanup-purge' ? '완전삭제' : p.kind === 'nas-archive' ? 'NAS로 옮기기' : '휴지통으로'}</span> <b>${esc(p.title)}</b></div>
      ${p.brief ? `<div class="cl-chips">${p.brief.split(' · ').map((c) => `<span class="badge">${esc(c)}</span>`).join('')}</div>` : ''}
      <div class="cl-row">${p.reportMd ? `<button class="btn-sm" data-rep="${esc(p.reportMd)}">무엇이 들었는지 보기</button>` : ''}<span style="flex:1"></span>
        <button class="btn-sm" data-deny="${esc(p.id)}">거절</button> <button class="btn-sm primary" data-ap="${esc(p.id)}">${p.kind === 'cleanup-purge' ? '완전삭제 승인' : '옮기기 승인'}</button></div></div>`).join('') || '<div class="empty">없음</div>'}</div>
    ${clArchiveCard(arc, gb)}
    <div id="clReport"></div>
    <div class="rcard"><b>기간·보호 설정</b>
      <div class="row" style="gap:6px;flex-wrap:wrap;margin-top:4px"><span>최근</span>${num('clMinAge', st.minAgeDays)}<span>일 안에 바뀐 파일은 제외 · 복구 가능한 휴지통</span>${num('clS1', st.stage1Days)}<span>일 → 삭제 대기</span>${num('clS2', st.stage2Days)}<span>일 → 완전삭제는 승인 후</span></div>
      <div class="row" style="gap:6px;margin-top:6px"><span>정기 검사</span><select id="clWd"><option value="">끔</option>${['일', '월', '화', '수', '목', '금', '토'].map((d, i) => `<option value="${i}"${r.schedule && Number(r.schedule.weekday ?? 0) === i ? ' selected' : ''}>매주 ${d}요일</option>`).join('')}</select><input id="clAt" type="time" value="${esc(r.schedule?.at || '03:00')}"></div>
      <div class="row" style="gap:6px;margin-top:6px"><span>삭제 방지 확장자</span><input id="clExt" style="flex:1" placeholder=".hwp .docx .pdf .pt" value="${esc((st.protectExt || []).join(' '))}"></div>
      <div class="empty" style="padding:0;font-size:12px">이 확장자 파일은 옮기거나 지우지 않고, 이런 파일이 든 폴더도 통째로 옮기지 않습니다. 제외 경로: ${esc((st.protect || []).join(' ; ') || '없음')}</div>
      <div style="margin-top:6px"><b style="font-size:13px">규칙별 기간</b>${(st.rules || []).map(ruleRow).join('')}</div>
      <div class="row" style="justify-content:flex-end;margin-top:6px"><span class="empty" style="padding:0;font-size:12px">저장하면 다음 검사부터 적용됩니다. 옮기기 전과 완전삭제 전에는 어떤 데이터인지 정리한 보고서가 만들어집니다.</span> <button class="btn-sm primary" id="clSave">저장</button></div></div>
    <div class="rcard"><b>휴지통</b>${r.trash.map((t) => `<div class="crow"><span class="ct">${esc(t.root)} · ${t.stage === 'stage1' ? '복구 가능' : '삭제 대기'} · ${esc(t.day)}</span> <span class="badge">${gb(t.bytes)}</span></div>`).join('') || '<div class="empty">비어 있음</div>'}
      <div class="row" style="margin-top:6px"><input id="clRestore" placeholder="복구할 원래 경로의 일부" style="flex:1"><button class="btn-sm" id="clRestoreGo">복구</button></div></div>
    <div class="rcard"><b>마지막 보고서 (큰 순)</b>${(r.top || []).map((i) => `<div class="crow"><span class="badge">${i.level === 'safe' ? '자동' : '확인'}</span> <span class="ct mono" style="font-size:12px">${esc(i.path)}</span> <span class="badge">${gb(i.size)}</span></div>`).join('') || '<div class="empty">없음</div>'}</div>
    <div class="rcard"><b>기록</b><details><summary>최근 ${(r.history || []).length}건</summary>${(r.history || []).map((h) => `<div class="empty" style="padding:0">${esc(new Date(h.at).toLocaleString())} · ${esc(h.msg)}</div>`).join('') || '<div class="empty">없음</div>'}</details></div>
  </div>`;
  const post = (p, b) => api(p, { method: 'POST', body: b }).catch((e) => ({ error: e.message }));
  $('#clRun').onclick = async () => { const x = await post('/api/cleanup/run', {}); toast(x.error || '검사·정리를 시작했습니다', 5000); };
  v.onclick = async (e) => {
    const rp = e.target.closest('[data-rep]');
    if (rp) {
      const x = await api(`/api/cleanup/report?name=${encodeURIComponent(rp.dataset.rep)}`).catch((er) => ({ error: er.message }));
      $('#clReport').innerHTML = x.error ? `<div class="err">${esc(x.error)}</div>`
        : `<div class="rcard"><div class="crow"><b class="ct">${esc(x.name)}</b> <button class="btn-sm" data-close-rep="1">닫기</button></div><div class="cl-md">${clMarkdown(x.text)}</div></div>`;
      $('#clReport').scrollIntoView({ block: 'start' });
      return;
    }
    if (e.target.closest('[data-close-rep]')) { $('#clReport').innerHTML = ''; return; }
    if (e.target.id === 'clSave') {
      const rules = (st.rules || []).filter((x) => x.days !== null).map((x) => ({ index: x.index, name: x.name, days: $(`#clRule${x.index}`).value }));
      const x = await post('/api/cleanup/settings', { min_age_days: $('#clMinAge').value, stage1_days: $('#clS1').value, stage2_days: $('#clS2').value, protect_ext: $('#clExt').value, rules,
        schedule: $('#clWd').value === '' ? '' : { weekday: Number($('#clWd').value), at: $('#clAt').value || '03:00' } });
      toast(x.error || '저장했습니다 (다음 검사부터 적용)', 5000); return viewCleanup();
    }
    const ap = e.target.closest('[data-ap]'), dn = e.target.closest('[data-deny]');
    if (ap || dn) {
      const kind = (ap || dn).closest('.cl-pend')?.dataset.kind;
      const ask = kind === 'cleanup-purge' ? '완전삭제를 승인할까요? 되돌릴 수 없습니다.' : kind === 'nas-archive' ? 'NAS로 옮기고, 사본을 확인한 파일만 로컬에서 지울까요?' : '휴지통으로 옮길까요? (복구 가능)';
      if (ap && !await confirmHubMessage(ask)) return;
      const x = await post('/api/cleanup/approve', { id: (ap || dn).dataset[ap ? 'ap' : 'deny'], approve: !!ap });
      toast(x.error || '처리했습니다', 5000); return viewCleanup();
    }
    if (e.target.id === 'clArcPlan' || e.target.id === 'clArcRun') {
      const dry = e.target.id === 'clArcPlan';
      if (!dry && !await confirmHubMessage('지금 NAS 보관을 실행할까요? 오래된 실험 데이터를 NAS로 옮기고, 사본을 확인한 파일만 로컬에서 지웁니다.')) return;
      e.target.disabled = true;
      const x = await post('/api/cleanup/archive/run', { dry });
      if (dry && x.reportMd) return viewCleanup().then(() => $(`[data-rep="${x.reportMd}"]`)?.click());
      toast(x.error || (dry ? '옮길 폴더가 없습니다' : 'NAS 보관을 시작했습니다. 끝나면 텔레그램으로 알려 드립니다'), 6000); return viewCleanup();
    }
    if (e.target.id === 'clArcRestoreGo') {
      const x = await post('/api/cleanup/archive/restore', { folder: $('#clArcRestore').value.trim() });
      toast(x.error || `NAS에서 ${x.restored || 0}개 파일을 되돌렸습니다`, 6000); return viewCleanup();
    }
    if (e.target.id === 'clRestoreGo') {
      const x = await post('/api/cleanup/restore', { text: $('#clRestore').value });
      toast(x.error || `복구 ${x.restored?.length || 0}개`, 6000); return viewCleanup();
    }
  };
}
HubPlugins.register({
  id: 'hub-cleanup',
  nav: [{ key: 'cleanup', icon: '🧹', label: '정리', when: () => !!state.hubCleanup }],
  views: { cleanup: () => viewCleanup() },
  open(param) { if (param !== 'cleanup') return false; select({ kind: 'cleanup' }); return true; },
});
