// ---------- autonomous research projects ----------
const PHASE_KO = { P1_ideation: '아이디어', P2_venue: '타겟 조사', P3_literature: '문헌·SOTA', P4_plan: '계획', P5_experiment: '실험', P6_analysis: '분석', P7_iterate: '재실험·재계획', P8_writing: '논문 작성', P9_review: '리뷰·수정', P10_submission: '투고 준비' };
const PHASE_DESC = {
  P1_ideation: '아이디어 후보를 여러 개 만들어 비교하고, 가장 좋은 주 아이디어와 예비 아이디어를 고릅니다.',
  P2_venue: '목표 학회·저널의 분량, 양식, 심사 기준, 마감을 조사해 투고할 곳을 정합니다.',
  P3_literature: '관련 연구와 최신 기술을 조사하고, 인용이 실제로 존재하는지 코드로 확인합니다.',
  P4_plan: '가설, 실험 설계, 베이스라인, 데이터셋, 지표, 일정을 정합니다.',
  P5_experiment: '구현 → 작은 테스트 → 본 실험 순서로 진행합니다. GPU는 대기열로 씁니다.',
  P6_analysis: '결과 파일에서 표와 그림을 생성하고, 가설이 맞았는지 판정합니다.',
  P7_iterate: '약점을 보완하기 위해 재실험하거나 계획을 다시 세웁니다(최대 3회).',
  P8_writing: '목표 학회 양식에 맞춰 LaTeX 논문을 씁니다.',
  P9_review: '리뷰어 관점으로 검토하고, 수치와 인용을 검증한 뒤 수정합니다.',
  P10_submission: '투고 패키지(형식·익명화·보충자료·커버레터·체크리스트)를 준비합니다. 실제 제출은 사용자가 합니다.',
};
const GOAL_KO = { P1_ideation: '아이디어 확정까지', P2_venue: '타겟 학회 결정까지', P3_literature: '문헌 조사까지', P4_plan: '실험 계획까지', P5_experiment: '실험 완료까지', P6_analysis: '결과 분석까지', P7_iterate: '재실험까지', P8_writing: '논문 초안까지', P9_review: '리뷰까지 마친 최종 논문', P10_submission: '투고 준비까지' };
// result verdict recorded by the director at done
const R_RESULT = { positive: ['양성', 'ok'], negative: ['음성', 'bad'], mixed: ['혼합', 'warn'] };
const resultBadge = (p) => (p.result && R_RESULT[p.result] ? `<span class="badge ${R_RESULT[p.result][1] === 'bad' ? 'lim' : 'c'}" title="${esc(p.result_summary || '')}">${R_RESULT[p.result][0]}</span>` : '');
const R_STATUS = { running: ['자율 진행 중', 'ok', '●'], waiting: ['대기 중', 'warn', '⏳'], paused: ['일시정지', 'muted', '⏸'], blocked: ['확인 필요', 'bad', '⚠'], done: ['목표 달성', 'ok', '✔'] };
const R_TABS = [['overview', '개요'], ['report', '보고서'], ['plan', '계획'], ['activity', '활동 기록'], ['outputs', '산출물'], ['settings', '브리프·설정']];


// JOURNAL.md "- <ISO time> text" lines → [{ts, text}]
function journalItems(txt) {
  return String(txt || '').split('\n').map((l) => l.match(/^-\s*(\d{4}-\d{2}-\d{2}T[\d:.]+Z?)\s*(.*)$/)).filter(Boolean)
    .map((m) => ({ ts: Date.parse(m[1]), text: m[2] }));
}
const relTime = (ms) => {
  const s = (Date.now() - ms) / 1000;
  if (s < 60) return '방금'; if (s < 3600) return `${Math.floor(s / 60)}분 전`;
  if (s < 86400) return `${Math.floor(s / 3600)}시간 전`; return `${Math.floor(s / 86400)}일 전`;
};
function goalProgress(p) {
  const phases = Object.keys(PHASE_KO);
  const goal = phases.includes(p.config?.goal) ? p.config.goal : 'P9_review';
  const upto = phases.slice(0, phases.indexOf(goal) + 1);
  const passed = upto.filter((ph) => p.gates?.[ph]?.passed).length;
  return { phases, upto, goal, passed, pct: Math.round((passed / upto.length) * 100), cur: phases.indexOf(p.phase) };
}

async function refreshResearch() {
  let r; try { r = await api('/api/research', { requireOk:true }); } catch { return false; }
  const rows = projects => JSON.stringify(projects?.map(p => [p.slug, p.name, p.phase, p.status, p.director?.busy]));
  const changed = rows(state.research) !== rows(r.projects || []);
  state.researchEnabled = Array.isArray(r.projects);
  state.research = r.projects || [];
  if (changed) queueHubPaint();
  if (state.sel.kind === 'research') paintResearch(true);
}

const researchMemory = new Map();
function researchState(slug) {
  if (!researchMemory.has(slug)) researchMemory.set(slug, { draft: '', sub: 'timeline', group: 'time', wrap: true });
  return researchMemory.get(slug);
}
function researchInbox(raw) {
  const lines = String(raw || '').split(/^## (.+?) · (.+?) \((unread|read)\)\s*$/gm);
  const cards = [];
  for (let i = 1; i < lines.length; i += 4) {
    cards.unshift(`<div class="r-msg-record"><div class="r-tools"><b>${esc(lines[i])} · ${esc(lines[i + 1])}</b><span class="pill ${lines[i + 2] === 'read' ? 'ok' : 'muted'}">${lines[i + 2] === 'read' ? '디렉터 확인' : '확인 대기'}</span></div>${md(lines[i + 3])}</div>`);
  }
  // Only the last 40 lines are available. A missing header says nothing about delivery.
  const partial = lines[0].replace(/^\uFEFF?# 사용자 → 디렉터 메시지\s*대시보드에서 보낸 메시지가 제목 줄 끝에[^\n]*/, '').trim();
  const tail = partial ? `<div class="r-msg-record"><b>이전 기록 · 확인 상태 알 수 없음</b>
    <pre class="mdpre">${esc(partial)}</pre></div>` : '';
  const recent = partial || String(raw || '').split('\n').length >= 40;
  return `<details class="rsec r-doc" data-rkeep="messages"><summary>보낸 메시지 · ${recent ? '최근 기록' : cards.length}</summary><div class="rsecb">
    ${(cards.join('') + tail) || '표시할 메시지가 없습니다.'}
    ${raw ? `<details data-rkeep="raw"><summary>원본 보기 · INBOX.md</summary><pre class="mdpre">${esc(raw)}</pre></details>` : ''}
  </div></details>`;
}
function researchStamp(d, ...keys) {
  const times = keys.map(k => d.savedAt?.[k] || d.outputs?.find(f => f.path?.toLowerCase() === 'research/' + k.toLowerCase() + '.md')?.mtime || 0);
  const ms = Math.max(...times);
  return ms ? ` · 저장 ${esc(new Date(ms).toLocaleString(uiLocale()))}` : '';
}
function researchPlanChanges(d, memory) {
  if (memory.plan && d.plan && d.plan !== memory.plan) memory.before = memory.plan;
  if (d.plan) memory.plan = d.plan;
  if (!memory.before || !d.plan || memory.before === d.plan) return '';
  const rows = s => s.split('\n').map(x => x.trim()).filter(Boolean);
  const old = rows(memory.before), now = rows(d.plan);
  const diff = (a, b, mark) => {
    const seen = new Set(b);
    return a.filter(x => !seen.has(x)).slice(0, 6).map(x => `<div>${mark} ${esc(x)}</div>`).join('');
  };
  return `<details data-rkeep="delta"><summary>직전 열람 이후 변경</summary>${diff(old, now, '−') + diff(now, old, '+') || '줄 순서 또는 공백 변경'}</details>`;
}
function researchDocument(d, memory, tab) {
  const report = tab === 'report', key = report ? 'REPORT' : 'PLAN';
  const phase = report ? d.phase : memory.phase || d.phase;
  const source = report ? [d.final, d.report].filter(Boolean).join('\n\n---\n\n') : d.plan;
  const meta = report ? (d.final ? 'FINAL + REPORT' : 'REPORT') : 'PLAN';
  return `<div class="rcard r-doc">
    <div class="r-tools"><b>${esc(d.name)} · ${report ? '보고서' : '연구 계획'}</b>
      <button class="ghost btn-sm" data-rcopy="${tab}" ${source ? '' : 'disabled'}>${ICO.copy} 마크다운 복사</button></div>
    <div class="ums">${meta} · 화면에 표시된 범위${d.iteration != null ? ` · 반복 ${esc(d.iteration)}` : ''}${researchStamp(d, key, report && d.final ? 'FINAL' : key)}</div>
    ${report ? '' : `<div class="r-tools"><span>진행 단계 · ${esc(PHASE_KO[d.phase] || d.phase)}</span><button class="linkbtn" data-ract-sub="decisions">관련 결정 보기</button></div>${researchPlanChanges(d, memory)}`}
    <div class="r-tools" id="rSections" data-phase="${esc(phase || '')}"></div>
    <div id="rArticle">${source ? md(source) : '<div class="empty">작성된 문서가 없습니다.</div>'}</div></div>`;
}
function bindResearchSections(memory) {
  const bar = $('#rSections');
  if (!bar) return;
  const heads = [...$('#rArticle').querySelectorAll('h2,h3,h4,h5,h6')];
  const phase = bar.dataset.phase, label = PHASE_KO[phase];
  const code = phase.split('_')[0];
  const needle = /^P\d+$/.test(code) ? new RegExp(`\\b${code}(?!\\d)`, 'i') : null;
  const matched = heads.find(h => needle?.test(h.textContent)) || heads.find(h => label && h.textContent.includes(label));
  if (heads.length) {
    const picker = document.createElement('select');
    picker.setAttribute('aria-label', '문서 목차');
    picker.add(new Option('문서 목차', ''));
    heads.forEach((h, i) => picker.add(new Option(h.textContent, i)));
    picker.onchange = () => {
      const h = heads[picker.value]; if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); h.scrollIntoView({ block: 'start' }); }
    };
    bar.append(picker);
  }
  if (memory.phase && $('[data-rcopy="plan"]')) {
    const note = document.createElement('span');
    note.textContent = `${code} · ${label || phase}` + (matched ? '' : ' · 해당 소제목 없음');
    bar.prepend(note);
    if (matched && memory.jump) { bar.querySelector('select').value = String(heads.indexOf(matched)); bar.querySelector('select').onchange(); }
    memory.jump = false;
  }
}

function researchActivity(d, memory, label) {
  const sub = memory.sub;
  const tab = (k, s) => `<button data-ract-sub="${k}" aria-pressed="${sub === k}" class="${sub === k ? 'on' : ''}">${s}</button>`;
  const head = `<div class="r-tools"><div class="seg" role="group" aria-label="활동 필터">${tab('timeline', '타임라인')}${tab('decisions', '결정')}${tab('failed', '실패 기록')}${tab('log', '실행 로그')}</div></div>`;
  if (sub === 'log') {
    return head + `<div class="r-tools"><button id="rLatest">최신 행</button>
      <button data-rcopy="log" ${d.harnessLog ? '' : 'disabled'}>${ICO.copy} 복사</button>
      <label><input id="rWrapLog" type="checkbox" ${memory.wrap ? 'checked' : ''}> 줄바꿈</label></div>
      <pre tabindex="0" aria-label="최근 실행 로그" class="mdpre r-log ${memory.wrap ? 'wrap' : ''}">${String(d.harnessLog || '(로그 없음)').trimEnd().split('\n').map(x => `<span>${esc(x) || ' '}</span>`).join('\n')}</pre>`;
  }
  if (sub === 'timeline') {
    let previous = '';
    const today = new Date().toLocaleDateString(uiLocale());
    const rows = journalItems(d.journal).reverse().map(x => {
      const dt = new Date(x.ts), day = dt.toLocaleDateString(uiLocale());
      const title = day === previous ? '' : `<h3>${day === today ? '오늘' : esc(day)}</h3>`;
      previous = day;
      return `${title}<div class="tli"><time class="tlt" title="${esc(dt.toLocaleString(uiLocale()))}">${esc(dt.toLocaleTimeString(uiLocale(), { hour: '2-digit', minute: '2-digit' }))}</time><span>${esc(x.text)}</span></div>`;
    });
    return head + `<div class="tl">${rows.join('') || '<div class="empty">아직 기록 없음</div>'}</div>`;
  }
  const fail = sub === 'failed';
  const raw = String(d[sub] || '').replace(/^# [^\n]*\n?/, '').trim();
  const saved = researchStamp(d, sub.toUpperCase());
  const parts = raw.split(/(?=^##\s)/m).filter(Boolean).reverse();
  const list = parts.map((part, i) => {
    const [title, ...rest] = part.trim().split('\n');
    const summary = title.replace(/^#+\s*/, '').slice(0, 150);
    return `<details data-rkeep="${sub}-${i}" ${!fail && !i ? 'open' : ''}><summary>${esc(summary)}</summary>
      ${md(title.length > 150 ? part : rest.join('\n'))}<button class="linkbtn" data-rtab="plan">연구 계획 보기</button></details>`;
  });
  const retry = journalItems(d.journal).reverse().find(x => /재시도|재실험|retry/i.test(x.text));
  return head + `<div class="rcard r-doc"><b>현재 상태 · ${esc(label)}${saved}</b>
    ${fail && raw ? `<span class="ums">최근 실패부터 표시합니다.${retry ? ` · ${esc(retry.text)}` : ''}</span>` : ''}
    ${list.join('') || (fail ? '기록된 실패 없음' : '기록된 결정 없음')}</div>`;
}
function keepResearchLog() {
  const box = $('.r-log');
  if (!box || box.scrollHeight - box.clientHeight - box.scrollTop < 2) return null;
  const span = [...box.children].find(x => x.offsetTop + x.offsetHeight > box.scrollTop);
  return { x: box.scrollLeft, y: box.scrollTop, row: span?.textContent, offset: span?.offsetTop - box.scrollTop };
}
function bindResearchLog(position, memory) {
  const box = $('.r-log');
  if (!box) return;
  const restore = p => {
    const row = p && [...box.children].find(x => x.textContent === p.row);
    box.scrollTop = !p ? box.scrollHeight : row ? row.offsetTop - p.offset : p.y;
    box.scrollLeft = p?.x || 0;
  };
  restore(position);
  $('#rLatest').onclick = () => restore(null);
  $('#rWrapLog').onchange = e => {
    const before = keepResearchLog();
    memory.wrap = e.target.checked;
    box.classList.toggle('wrap', memory.wrap);
    restore(before);
  };
}

let rCache = { slug: null, json: '', data: null };
function viewResearch() {
  const slug = state.sel.id;
  state.rtab = state.rtab || {};
  const memory = researchState(slug);
  rComposing = false;
  rCache = { slug, json: '', data: null };
  $('#bar').onclick = async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.ract === 'more') {
      e.stopPropagation();
      return openMoreMenu(b, [
        !IS_REMOTE ? { label: '탐색기에서 폴더 열기', icon: ICO.folder, onClick: () => researchAction(slug, 'folder') } : null,
        { label: '파생 연구 만들기', icon: ICO.plus, onClick: () => researchAction(slug, 'derive') },
      ]);
    }
    if (b.dataset.ract) return researchAction(slug, b.dataset.ract);
  };
  $('#view').onclick = async (e) => {
    const t = e.target.closest('[data-rtab]');
    if (t) {
      if (t.dataset.rtab === 'plan') { memory.phase = t.dataset.phase; memory.jump = !!memory.phase; }
      state.rtab[slug] = t.dataset.rtab; rCache.json = ''; return paintResearch(); }
    const asub = e.target.closest('[data-ract-sub]');
    if (asub) { state.rtab[slug] = 'activity'; memory.sub = asub.dataset.ractSub; rCache.json = ''; return paintResearch(); }
    const rcopy = e.target.closest('[data-rcopy]');
    if (rcopy) {
      const k = rcopy.dataset.rcopy;
      if (rCache.data) copyText(k === 'report' ? [rCache.data.final, rCache.data.report].filter(Boolean).join('\n\n---\n\n') : k === 'log' ? rCache.data.harnessLog : rCache.data.plan || '', rcopy);
      return;
    }
    const a = e.target.closest('[data-ract]');
    if (a) return researchAction(slug, a.dataset.ract);
    const f = e.target.closest('[data-rfile]');
    if (f) return openResearchFile(slug, f.dataset.rfile);
    if (e.target.closest('[data-rsyn]')) return openLineageDialog('synthesis', [slug]);
    const g = e.target.closest('[data-rgo]');
    if (g) return select({ kind: 'research', id: g.dataset.rgo });
  };
  $('#view').innerHTML = '<div class="empty" style="padding:20px">불러오는 중…</div>';
  paintResearch();
}
// new derived / synthesis project
function openLineageDialog(kind, preset = []) {
  const done = state.research.filter((p) => p.status === 'done' || preset.includes(p.slug));
  const base = state.research.find((p) => p.slug === preset[0]);
  const pick = kind === 'synthesis' ? `<div><b>분석할 연구</b> (2개 이상)<div class="rsyn">${done.map((p) => `<label class="row" style="gap:6px"><input type="checkbox" value="${esc(p.slug)}" ${preset.includes(p.slug) || p.result === 'negative' || p.result === 'mixed' ? 'checked' : ''}> ${esc(p.name)} ${resultBadge(p)}</label>`).join('') || '<div class="empty">끝난 연구가 없습니다</div>'}</div></div>` : '';
  const body = `
    ${kind === 'derived' ? `<div class="empty" style="padding:0">기반 연구 · <b>${esc(base?.name || preset[0])}</b> ${base ? resultBadge(base) : ''} <p>원본은 그대로 유지됩니다. 디렉터가 결과와 실패 기록을 읽고 필요한 코드와 데이터만 새 연구로 복사합니다.</p></div>` : '<div class="empty" style="padding:0">끝난 연구들의 결과(특히 음성 결과)를 비교·분석해 공통 원인과 교훈을 정리하는 논문입니다. 수치는 각 연구의 결과 파일에서만 가져옵니다.</div>'}
    ${pick}
    <label>새 연구 이름<br><input id="lName" style="width:100%" value="${esc(kind === 'derived' ? (base?.name || '') + ' 후속' : '')}" placeholder="${kind === 'synthesis' ? '예: DT 재구성 접근들의 음성 결과 분석' : ''}"></label>
    <label>방향${kind === 'derived' ? ' (FINAL.md의 "다음 선택지"를 참고해 적거나, 비우면 디렉터가 제안 중에서 고릅니다)' : ''}<br><textarea id="lDir" rows="6" style="width:100%" placeholder="${kind === 'synthesis' ? '예) 세 연구가 공통으로 실패한 이유가 측정 기준 때문인지 방법 때문인지 밝히고, 언제 이 접근이 통하는지 정리' : '예) 음성 결과의 원인으로 보인 조명 변화만 통제한 조건에서 다시 검증'}"></textarea></label>
    <label>목표 학회·저널 (선택)<br><input id="lVenue" style="width:100%" placeholder="비우면 디렉터가 조사해 정합니다"></label>`;
  const d = openDrawer({ title: kind === 'synthesis' ? '종합 논문 만들기' : '파생 연구 만들기', bodyHTML: body, footerHTML: '<button data-drw-close>취소</button><button class="primary" id="lOk">만들고 시작</button>', width: 480 });
  $('#lOk', d).onclick = async () => {
    const parents = kind === 'synthesis' ? [...d.querySelectorAll('.rsyn input:checked')].map((x) => x.value) : preset;
    const dir = $('#lDir', d).value.trim() || (kind === 'derived' ? '기반 연구 FINAL.md의 "다음 선택지" 중 가장 유망한 방향을 골라 진행 (선택 이유를 DECISIONS.md에 기록)' : '');
    const payload = { name: $('#lName', d).value.trim(), direction: dir, venue: $('#lVenue', d).value.trim(), kind, parents };
    if (!payload.name || !payload.direction) return toast('이름과 방향을 입력하세요');
    if (kind === 'synthesis' && parents.length < 2) return toast('분석할 연구를 2개 이상 고르세요');
    $('#lOk', d).disabled = true;
    const r = await api('/api/research/new', { method: 'POST', body: payload });
    if (r.error) { $('#lOk', d).disabled = false; return toast(r.error, 6000); }
    d.close();
    await Promise.all([refreshOverview(), refreshResearch()]);
    select({ kind: 'research', id: r.slug });
  };
}
async function researchAction(slug, act) {
  if (act === 'open') {
    const r = await api('/api/research/open', { method: 'POST', body: { slug } });
    if (r.error) return toast(r.error);
    await refreshOverview();
    return r.term ? select({ kind: 'term', id: String(r.term) }) : select({ kind: 'console', id: String(r.console) });
  }
  if (act === 'pause' || act === 'resume') {
    await api('/api/research/control', { method: 'POST', body: { slug, action: act } });
    toast(act === 'pause' ? '일시정지 — 지금 하던 턴이 끝나면 멈춥니다' : '자율 진행을 재개합니다');
    rCache.json = ''; return refreshResearch();
  }
  if (act === 'submit') {
    if (!await confirmHubMessage('이 연구를 이어서 투고 패키지(형식·익명화·보충자료·커버레터·체크리스트)까지 준비합니다. 실제 제출은 직접 하셔야 합니다. 진행할까요?')) return;
    const r = await api('/api/research/submit', { method: 'POST', body: { slug } });
    if (r.error) return toast(r.error, 6000);
    toast('투고 준비를 시작했습니다'); rCache.json = ''; return refreshResearch();
  }
  if (act === 'derive') return openLineageDialog('derived', [slug]);
  if (act === 'folder') { await api('/api/research/folder', { method: 'POST', body: { slug } }); return toast('탐색기에서 폴더를 열었습니다 (PC)'); }
  if (act === 'send') {
    const box = $('#rMsg'), memory = researchState(slug);
    const text = box?.value.trim();
    if (!text || memory.sending || rComposing) return;
    const original = box.value;
    memory.sending = true;
    const submit = $('[data-ract="send"]');
    if (submit) submit.disabled = true;
    try {
      const result = await api('/api/research/msg', { method: 'POST', body: { slug, text } });
      if (!result.ok || result.error) throw new Error(result.error || '메시지 접수를 확인하지 못했습니다.');
      if (memory.draft === original) memory.draft = '';
      if (state.sel.kind === 'research' && state.sel.id === slug) {
        if ($('#rMsg')?.value === original) $('#rMsg').value = '';
        rCache.json = '';
        paintResearch(true);
      }
      toast(result.delivered ? '디렉터에게 바로 전달했습니다' : '메시지함에 저장했습니다. 디렉터 확인 대기 중입니다.', 5000);
    } catch (err) { toast(err.message); }
    finally {
      memory.sending = false;
      if (state.sel.kind === 'research' && state.sel.id === slug && $('[data-ract="send"]')) $('[data-ract="send"]').disabled = false;
    }
  }
}
async function openResearchFile(slug, rel) {
  const d = document.createElement('div');
  d.className = 'dlg';
  d.innerHTML = `<div class="box wide"><div class="row"><h3 style="flex:1;margin:0">${esc(rel)}</h3><button id="fvClose">닫기</button></div><div id="fvBody" class="fvbody">불러오는 중…</div></div>`;
  document.body.appendChild(d);
  d.onclick = (e) => { if (e.target === d || e.target.id === 'fvClose') d.remove(); };
  if (/\.(png|jpe?g|pdf)$/i.test(rel)) { $('#fvBody', d).innerHTML = '<div class="empty">이미지·PDF는 PC에서 "폴더 열기"로 확인하세요.</div>'; return; }
  const r = await api(`/api/research/file?slug=${encodeURIComponent(slug)}&path=${encodeURIComponent(rel)}`);
  const body = $('#fvBody', d);
  if (r.error) { body.innerHTML = `<div class="err">${esc(r.error)}</div>`; return; }
  if (/\.md$/i.test(rel)) body.innerHTML = md(r.text);
  else if (/\.json$/i.test(rel)) { let t = r.text; try { t = JSON.stringify(JSON.parse(r.text), null, 2); } catch {} body.innerHTML = `<pre class="mdpre">${esc(t)}</pre>`; }
  else body.innerHTML = `<pre class="mdpre">${esc(r.text)}</pre>`;
}

let rComposing = false, rRequest = 0;
async function paintResearch(auto) {
  const gen = viewGen, slug = state.sel.id;
  const memory = researchState(slug), request = ++rRequest;
  const d = await api(`/api/research/detail?slug=${encodeURIComponent(slug)}`).catch((e) => ({ error: e.message }));
  if (request !== rRequest || gen !== viewGen || state.sel.kind !== 'research' || state.sel.id !== slug) return;
  if (d.error) {
    if (auto && rCache.data) {
      if (!$('#rReadError')) $('.rwrap')?.insertAdjacentHTML('afterbegin', '<div id="rReadError" role="alert" class="err">최근 기록을 읽지 못해 이전 내용을 표시합니다.</div>');
    } else { $('#view').innerHTML = `<div role="alert" class="err">${esc(d.error)}</div>`; rCache.json = ''; }
    return;
  }
  $('#rReadError')?.remove();
  const tab = state.rtab?.[slug] || 'overview';
  // only what this page shows: GPU lease ids/labels, not their live memory/heartbeat numbers
  const json = JSON.stringify(d) + tab + JSON.stringify((state.gpu?.active || []).map((t) => [t.id, t.label]));
  if (json === rCache.json) return; // nothing changed → keep scroll / typing
  // don't rebuild the page under the user's hands: while typing in the message box (or composing
  // Korean), or with text selected, try again on the next refresh
  const ae = document.activeElement;
  if (auto && ((ae?.id === 'rMsg' && (ae.value || rComposing)) || String(window.getSelection?.() || '').length)) return;
  const inPlace = rCache.tab === tab && rCache.sub === memory.sub;
  const logPos = inPlace ? keepResearchLog() : null;
  const openState = inPlace ? new Map([...$('#view').querySelectorAll('details[data-rkeep]')].map(el => [el.dataset.rkeep, el.open])) : new Map();
  const scrollTop = inPlace ? $('.r-body')?.scrollTop : 0;
  rCache = { slug, json, data: d, tab, sub: memory.sub };

  const [label, tone] = R_STATUS[d.status] || [d.status, 'muted'];
  const running = !['paused', 'blocked', 'done'].includes(d.status);
  const blockedOverview = d.status === 'blocked' && tab === 'overview';
  setBar(`<h2 class="research-title" title="${esc(d.name)}">${ICO.flask} <span>${esc(d.name)}</span></h2>${blockedOverview ? '' : `<span class="pill ${tone}">${esc(label)}</span>`}
    <button class="btn-sm" data-ract="open">디렉터 화면</button>
    ${blockedOverview ? '' : running ? '<button class="btn-sm" data-ract="pause">일시정지</button>' : `<button data-ract="resume" class="btn-sm${d.status === 'blocked' ? '' : ' primary'}">${d.status === 'done' ? '다시 진행' : '재개'}</button>`}
    <button class="ghost icon-btn btn-sm" data-ract="more" aria-label="연구 메뉴" aria-haspopup="menu" aria-expanded="false">${ICO.more}</button>`);

  const prog = goalProgress(d);
  const msgVal = memory.draft;
  const tabs = `<div class="tablist research-tabs" role="tablist" aria-label="연구 보기" style="padding:0 var(--page-pad);background:var(--panel)">${R_TABS.map(([k, t]) => `<button role="tab" data-rtab="${k}" aria-selected="${k === tab}" class="${k === tab ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  let body = '';

  if (tab === 'overview') {
    const rv = d.review;
    const benchHtml = rv?.bench
      ? (isEnUI() ? `<b>Worst #${rv.bench.worst}</b>/${rv.bench.of} papers (target ≤ #${rv.maxRank})` : `<b>최저 ${rv.bench.worst}위</b>/${rv.bench.of}편 (기준 ${rv.maxRank}위 이내)`)
      : '아직 없음';
    const reviewCard = rv ? `<div class="rban ${rv.passed ? 'ok' : 'warn'}"><div><b>리뷰 루프 ${rv.rounds}/${rv.max}라운드</b> · 최근 판정 <b>${esc(rv.recommendation || '없음')}</b> (기준 ${esc(rv.min)} 이상)
        · 채택 논문 비교 ${benchHtml}</div>
        ${rv.passed ? '<div>종료 기준 충족</div>' : `<div class="empty" style="padding:0">남은 조건: ${esc(rv.reasons.join(' · '))}</div>`}
        ${rv.stalled ? '<div>최근 라운드에서 판정이 나아지지 않아 실험 보강(P7)으로 돌아가도록 안내 중</div>' : ''}</div>` : '';
    const nextPhase = prog.cur >= 0 ? prog.upto[prog.cur + 1] : '';
    const nextAction = d.status === 'done' ? '' : `<div class="rnow"><span class="empty">다음 작업</span> <b>${esc(d.next_action || PHASE_KO[nextPhase] || '단계 확인 대기')}</b></div>`;
    const banner = d.status === 'blocked'
      ? `<div class="rban bad"><b>확인이 필요합니다</b><div>${esc(d.blocked_reason || '')}</div>${d.questions?.split('\n').length > 2 ? md(d.questions) : ''}${nextAction}<div class="row"><button class="primary" data-ract="resume">해결했어요 · 재개</button><span class="empty">또는 하단 입력창으로 지시</span></div></div>`
      : d.status === 'done'
        ? `<div class="rban ok"><b>목표(${esc(GOAL_KO[prog.goal])})에 도달했습니다</b> ${resultBadge(d)}${d.result_summary ? ` <span class="empty">${esc(d.result_summary)}</span>` : ''}
            <div class="row" style="margin:6px 0">${prog.goal !== 'P10_submission' ? '<button class="primary" data-ract="submit" title="이 연구를 이어서 투고 패키지까지 준비 (제출은 직접)">투고 준비 진행</button>' : '<span class="empty">투고 패키지: 산출물 탭 → research/submission · 제출은 직접 하세요</span>'}
              <button data-ract="derive">파생 연구 만들기</button>
              <button data-rsyn="1">종합 논문에 포함</button></div>
            ${d.final ? md(d.final) : '<div>산출물 탭에서 결과를 확인하세요.</div>'}</div>`
        : d.status === 'waiting'
          ? `<div class="rban warn"><b>기다리는 중</b> — ${esc(d.wait_reason || '')}${d.wake_at ? (isEnUI() ? ` · Auto-resume at <b>${esc(new Date(d.wake_at).toLocaleString(uiLocale()))}</b>` : ` · <b>${esc(new Date(d.wake_at).toLocaleString(uiLocale()))}</b>에 자동 재개`) : ''}<div class="row"><button data-ract="resume">지금 깨우기</button></div></div>`
          : d.status === 'paused' ? `<div class="rban muted"><b>일시정지됨</b> — 상단 재개를 누르면 이어서 진행합니다.</div>` : '';
    const steps = prog.phases.map((ph, i) => {
      const beyond = i > prog.phases.indexOf(prog.goal);
      const cls = d.gates?.[ph]?.passed ? 'done' : i === prog.cur ? 'cur' : beyond ? 'off' : '';
      const numTxt = d.gates?.[ph]?.passed ? '✓' : String(i + 1).padStart(2, '0');
      return `<button data-rtab="plan" data-phase="${ph}" class="rstep ${cls}" title="${esc(PHASE_DESC[ph])}"><span class="n">${numTxt}</span><span class="l">${PHASE_KO[ph]}</span></button>`;
    }).join('');
    const items = journalItems(d.journal).slice(-8).reverse();
    const dir = (d.dir || '').toLowerCase();
    const myGpu = dir ? (state.gpu?.active || []).filter((t) => (t.requester?.cwd || '').toLowerCase().startsWith(dir) || (t.command || '').toLowerCase().includes(dir)) : [];
    body = `
      <div class="rcard">
        <div class="rnow"><span class="empty">지금 단계</span> <b>${esc(PHASE_KO[d.phase] || d.phase)}</b> · ${esc(label)}${running && !d.questions ? ' · 사용자 확인 없음' : ''}</div><div class="ums">${esc(PHASE_DESC[d.phase] || '')}</div>
        ${banner}
        ${blockedOverview ? '' : nextAction}
      </div>
      ${reviewCard}
      <div class="rcard">
        <div class="rprog"><div><b>진행률</b> <span class="empty">목표: ${esc(GOAL_KO[prog.goal])}</span></div><b>${prog.pct}%</b></div>
        <span class="ubar" aria-hidden="true"><i style="width:${Math.max(2, Math.min(100, prog.pct))}%;background:${prog.pct >= 100 ? 'var(--ok)' : 'var(--accent)'}"></i></span>
        <details data-rkeep="progress"><summary>진행률 계산 기준</summary>목표까지 ${prog.upto.length}단계 중 ${prog.passed}단계 통과</details>
        <div class="rsteps">${steps}</div>
        ${d.lineage ? `<div><span class="empty">${d.lineage.kind === 'derived' ? '기반 연구' : '종합 대상'}</span> ${d.lineage.parents.map((x) => `<button class="linkbtn" data-rgo="${esc(x.slug)}">${esc(x.name || x.slug)}</button>`).join(' · ')}</div>` : ''}
        ${d.children?.length ? `<div><span class="empty">이어진 연구</span> ${d.children.map((c) => `<button class="linkbtn" data-rgo="${esc(c)}">${esc((state.research.find((x) => x.slug === c) || {}).name || c)}</button>`).join(' · ')}</div>` : ''}
        <div class="empty" style="padding:0">디렉터 ${d.director ? `<span class="dot ${d.director.busy ? 'busy' : 'idle'}" style="display:inline-block;width:7px;height:7px;margin:0 4px 0 0;vertical-align:middle"></span>` + (d.director.busy ? '작업 중' : '대기') + ` · ${d.director.term ? 't:' + d.director.term : 'c:' + d.director.console}` : '<span class="dot dead" style="display:inline-block;width:7px;height:7px;margin:0 4px 0 0;vertical-align:middle"></span>실행 중 아님 (워치독이 자동 재개)'} · 시작 ${esc(d.created_at ? new Date(d.created_at).toLocaleDateString(uiLocale()) : '-')} · 갱신 ${d.updated_at ? relTime(Date.parse(d.updated_at)) : '-'}</div>
        ${d.workers?.length ? `<div><span class="empty">워커</span> ${d.workers.map((w) => `<span class="badge">${esc(w.id)} ${esc(w.status || '')}</span>`).join(' ')}</div>` : ''}
        ${myGpu.length ? `<div><span class="empty">GPU</span> ${myGpu.map((t) => `<span class="badge c">${esc(t.label || t.id)}</span>`).join(' ')}</div>` : ''}
      </div>
      <section class="list-sec">
        <div class="list-sec-hd"><h3>최근 활동</h3><button data-rtab="activity" class="ghost btn-sm">전체 기록 →</button></div>
        <div class="tl">${items.map((x) => `<div class="tli"><span class="tlt">${relTime(x.ts)}</span><span>${esc(x.text)}</span></div>`).join('') || '<div class="empty">아직 기록 없음</div>'}</div>
      </section>`;
  } else if (tab === 'report' || tab === 'plan') {
    body = researchDocument(d, memory, tab);
  } else if (tab === 'activity') {
    body = researchActivity(d, memory, label);
  } else if (tab === 'outputs') {
    const outs = d.outputs || [];
    const INTERNAL = /^(CLAUDE|JOURNAL|INBOX|DECISIONS|FAILED|QUESTIONS|MEMORY|README|BRIEF|STATE)\.md$/i;
    const isMain = (f) => ['video', 'audio', 'pdf', 'image', 'html'].includes(f.kind) || /^(docx|xlsx|pptx|ply|glb|obj)$/.test(f.ext)
      || (f.kind === 'markdown' && !INTERNAL.test(f.name)) || /(^|\/)main\.tex$/i.test(f.path);
    const main = outs.map((f, i) => [f, i]).filter(([f]) => isMain(f));
    const card = ([f, i]) => `<div class="acard" data-rout="${i}">
        <div class="athumb">${f.kind === 'image' ? `<img loading="lazy" src="${rRawUrl(slug, f.path)}" alt="">` : `<span>${ART_ICON[f.kind] || ART_ICON.file}</span>`}</div>
        <div class="ameta"><b><button class="linkbtn" title="${esc(f.path)}">${esc(f.name)}</button></b>
          <span class="ums">${esc(f.path.split('/').slice(0, -1).join('/') || '(루트)')} · ${fmtSize(f.size)} · ${relTime(f.mtime)}</span></div><button class="asend" data-rsend="${i}" aria-label="세션에 보내기" title="이 파일을 세션에 보내기 (경로 멘션)">${window.UI_ICO.arrowUpRight}</button></div>`;
    const pairs = memory.all ? outs.map((f, i) => [f, i]) : main;
    const group = memory.group === 'folder' ? artFolderGroups : artTimeline;
    const warning = d.outputErrors ? `<div class="err" role="alert">일부 경로나 파일을 읽지 못했습니다. (${Number(d.outputErrors)})</div>` : '';
    const head = `<div class="r-tools"><div class="seg" role="group" aria-label="산출물 범위">
      <button data-rout-mode="main" aria-pressed="${!memory.all}" class="${!memory.all ? 'on' : ''}">주요 <span class="seg-cnt">${main.length}</span></button>
      <button data-rout-mode="all" aria-pressed="${!!memory.all}" class="${memory.all ? 'on' : ''}">전체 <span class="seg-cnt">${outs.length}</span></button></div>
      <select id="rGroup" aria-label="묶기"><option value="time">날짜별</option><option value="folder" ${memory.group === 'folder' ? 'selected' : ''}>폴더별</option></select>
      ${artOrderSel()}</div>
      <div class="ums">${esc(PHASE_KO[d.phase] || d.phase)} · ${esc(d.dir || d.name)}</div>${warning}`;
    const empty = !memory.all && outs.length ? '<button class="linkbtn" data-rout-mode="all">코드와 임시 파일 전체 보기</button>' : '';
    body = head + (pairs.length ? group(pairs, card) : d.outputErrors && !outs.length ? '' : `<div class="empty">아직 산출물이 없습니다. 실험 결과나 보고서를 저장하면 여기에 표시됩니다. ${empty}</div>`);
  } else if (tab === 'settings') {
    body = `<section class="list-sec r-doc">
        <div class="list-sec-hd"><h3>연구 설정</h3></div>
        <div class="list-row r-goal"><div class="list-row-main"><label for="rGoal"><b>목표 지점</b></label><div class="ums">이 단계의 게이트를 통과하면 디렉터가 스스로 마무리합니다.</div></div>
          <div class="list-row-acts"><select id="rGoal">${Object.entries(GOAL_KO).map(([k, v]) => `<option value="${k}" ${k === (memory.goal || prog.goal) ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select><button class="primary btn-sm" id="rGoalSave">저장</button></div></div>
        <div class="list-row"><div class="list-row-main"><b>목표 학회·저널</b><div class="ums">${esc(d.config?.venue_hint || '(디렉터가 조사해 결정)')}${d.config?.deadline ? ` · 마감 ${esc(d.config.deadline)}` : ''}</div></div></div>
        <div class="list-row"><div class="list-row-main"><b>폴더 경로</b><div class="ums mono">${esc(d.dir)}</div></div><button class="ghost btn-sm" id="rCopyDir">${ICO.copy} 복사</button></div>
      </section>
      <div class="rcard r-doc"><b>연구 브리프 (처음 주신 방향)</b>${md(d.brief)}</div>
      ${researchInbox(d.inbox)}`;
  }
  const hadFocus = document.activeElement?.id === 'rMsg';
  const caret = hadFocus ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;
  const footer = tab === 'overview'
    ? `<div class="r-footer"><label for="rMsg">디렉터</label><input id="rMsg" placeholder="지시 입력"><button class="${d.status === 'blocked' ? '' : 'primary'}" data-ract="send" ${memory.sending ? 'disabled' : ''}>보내기</button></div>`
    : '';
  $('#view').innerHTML = `<div class="r-shell">${tabs}<div class="r-body"><div class="rwrap"><h2 class="sr-only">${esc(R_TABS.find(([k]) => k === tab)?.[1] || d.name)}</h2>${body}</div></div>${footer}</div>`;
  for (const el of $('#view').querySelectorAll('details[data-rkeep]')) if (openState.has(el.dataset.rkeep)) el.open = openState.get(el.dataset.rkeep);
  $('.r-body').scrollTop = scrollTop || 0;
  bindResearchLog(logPos, memory);
  bindResearchSections(memory);
  const mi = $('#rMsg');
  if (mi) {
    mi.value = msgVal;
    mi.oninput = () => { memory.draft = mi.value; };
    mi.onkeydown = (e) => { if (e.key === 'Enter' && !e.isComposing) researchAction(slug, 'send'); };
    mi.addEventListener('compositionstart', () => { rComposing = true; });
    mi.addEventListener('compositionend', () => { rComposing = false; });
    if (hadFocus) { mi.focus(); try { mi.setSelectionRange(caret[0], caret[1]); } catch {} }
  }
  if (tab === 'outputs') {
    const outs = d.outputs || [];
    $('#view').querySelectorAll('[data-rout-mode]').forEach((b) => (b.onclick = () => { memory.all = b.dataset.routMode === 'all'; rCache.json = ''; paintResearch(); }));
    $('#rGroup').onchange = e => { memory.group = e.target.value; rCache.json = ''; paintResearch(); };
    bindArtOrder(() => { rCache.json = ''; paintResearch(); });
    $('#view').querySelectorAll('[data-rout]').forEach((el) => (el.onclick = (e) => {
      const f = outs[Number(el.dataset.rout)];
      const abs = rAbs(d.dir, f.path);
      if (e.target.closest('[data-rsend]')) return sendPathDialog(abs);
      openArtifact(null, { ...f, title: f.path, abs }, rRawUrl(slug, f.path));
    }));
  }
  const gs = $('#rGoalSave');
  if (gs) {
    const field = $('#view #rGoal');
    field.onchange = () => { memory.goal = field.value; };
    gs.onclick = async () => {
      gs.disabled = field.disabled = true;
      try {
        const result = await api('/api/research/goal', { method: 'POST', body: { slug, goal: field.value } });
        if (result.error) throw new Error(result.error);
        if (memory.goal === field.value) delete memory.goal;
        toast('목표 지점을 바꿨습니다');
        if (gen === viewGen && state.sel.id === slug) { rCache.json = ''; paintResearch(); }
      } catch (e) { toast(e.message); }
      finally { gs.disabled = field.disabled = false; }
    };
  }
  const cd = $('#rCopyDir');
  if (cd) cd.onclick = () => copyText(d.dir);
}
