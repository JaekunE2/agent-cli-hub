'use strict';

function openProjectCandidates(project, task) {
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const drawer = openDrawer({ title: '작업 후보 비교', focus: true, width: 600,
    bodyHTML: '<p role="status" data-candidates-status>비교 기록을 확인 중…</p><div data-candidates-results></div><div data-candidates-form></div>' });
  const status = $('[data-candidates-status]', drawer), results = $('[data-candidates-results]', drawer);
  const fields = $('[data-candidates-form]', drawer);
  const url = '/api/projects/candidates?' + new URLSearchParams({ project, task });
  let current, busy = false, timer;
  const request = body => api(url, { method: 'POST', body, requireOk: true });
  const report = error => { if (drawer.isConnected) status.textContent = error.message; };
  function paint(data) {
    if (!drawer.isConnected) return;
    current = data.run;
    status.textContent = current?.state === 'running' ? '두 후보를 실행하고 공통 테스트를 확인 중입니다.'
      : current?.state === 'interrupted' ? 'Hub 재시작으로 이전 비교 실행을 확인할 수 없습니다.'
        : current?.applied ? '선택한 후보를 작업 브랜치에 적용했습니다.' : '';
    const render = JSON.stringify(current || null);
    if (results.dataset.render !== render) {
      results.dataset.render = render;
      results.innerHTML = (current?.candidates || []).map(row => {
        const state = row.state === 'checking' ? '테스트 중' : row.state === 'running' ? '실행 중' :
          ({ pass: '테스트 통과', fail: '테스트 실패', unknown: '테스트 확인 불가' })[row.check] || '실행 실패';
        return `<section class="drw-sec"><h3>${esc(row.label)}</h3><p>${esc(state)}${row.fileCount ? ` · 변경 ${row.fileCount}개` : ''}</p>
          ${row.error || row.testSummary ? `<p class="ums">${esc(row.error || row.testSummary)}</p>` : ''}
          ${row.termId || row.sessionId ? `<button type="button" class="ghost btn-sm" data-candidate-open="${row.id}">실행 열기</button>` : ''}
          ${row.commit ? `<button type="button" class="ghost btn-sm" data-candidate-diff="${row.id}">변경 보기</button>` : ''}
          ${local && !current.applied && current.state === 'done' && row.check === 'pass'
            ? `<button type="button" class="btn-sm" data-candidate-apply="${row.id}">이 후보 적용</button>` : ''}<div data-candidate-patch></div></section>`;
      }).join('');
    }
    fields.hidden = !local || current?.state === 'running';
    if (!fields.firstChild && local) {
      const options = data.options.map(row => `<option value="${esc(row.id)}">${esc(row.label)}</option>`).join('');
      fields.innerHTML = `<form class="review-controls">
        <label>후보 1<select name="first">${options}</select></label>
        <label>후보 2<select name="second">${options}</select></label>
        <label>공통 테스트 파일<input name="path" required maxlength="260" placeholder="tests/work.test.js"></label>
        <button type="submit" class="primary btn-sm">비교 실행</button></form>`;
      const form = $('form', fields);
      form.elements.second.selectedIndex = 1;
      form.elements.path.value = current?.path || data.preferredPath || '';
      form.onsubmit = async event => {
        event.preventDefault();
        if (busy) return;
        busy = true;
        event.submitter.disabled = true;
        status.textContent = '비교 실행을 준비 중입니다…';
        try { paint(await request({ action: 'start', path: form.elements.path.value.trim(),
          candidates: [form.elements.first.value, form.elements.second.value] })); }
        catch (error) { report(error); }
        finally { busy = false; event.submitter.disabled = false; }
      };
    }
    clearTimeout(timer);
    if (current?.state === 'running') timer = setTimeout(() => { if (drawer.isConnected) void load(); }, 2500);
  }
  async function load() { try { paint(await api(url, { requireOk: true })); } catch (error) { report(error); } }
  results.onclick = async event => {
    const button = event.target.closest('button');
    if (!button || busy) return;
    const row = current?.candidates.find(item => [button.dataset.candidateOpen, button.dataset.candidateDiff, button.dataset.candidateApply].includes(item.id));
    if (!row) return;
    if (button.dataset.candidateOpen) {
      drawer.close();
      return row.termId ? select({ kind: 'term', id: String(row.termId) }, 'chat') : select({ kind: 'structured', id: row.sessionId });
    }
    busy = true;
    button.disabled = true;
    try {
      if (button.dataset.candidateDiff) {
        const { diff, truncated } = await api(url + '&candidate=' + encodeURIComponent(row.id), { requireOk: true });
        const patch = document.createElement('pre');
        patch.className = 'mdpre';
        patch.textContent = diff + (truncated ? '\n… 앞부분만 표시합니다.' : '');
        $('[data-candidate-patch]', button.closest('section')).replaceChildren(patch);
      } else if (confirm(`${row.label} 후보의 검증된 변경을 현재 작업 브랜치에 적용할까요?`)) {
        paint(await request({ action: 'apply', id: current.id, candidateId: row.id }));
        void refreshOverview();
      }
    } catch (error) { report(error); }
    finally { busy = false; button.disabled = false; }
  };
  void load();
}
