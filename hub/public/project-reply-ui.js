'use strict';

function cardDiffLocations(diff, files) {
  const locations = [];
  let before, after, oldLine, newLine;
  const fileAt = (text, side) => {
    const value = text.slice(4).replace(/\t$/, '');
    return files.find(file => value === side + file || value === JSON.stringify(side + file));
  };
  for (const line of diff.split('\n')) {
    if (line.startsWith('diff --git ')) { before = after = oldLine = newLine = undefined; continue; }
    if (oldLine === undefined && line.startsWith('--- ')) { before = fileAt(line, 'a/'); continue; }
    if (oldLine === undefined && line.startsWith('+++ ')) { after = fileAt(line, 'b/'); continue; }
    const hunk = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
    if (hunk) { oldLine = Number(hunk[1]); newLine = Number(hunk[2]); continue; }
    if (oldLine === undefined) continue;
    const side = line[0];
    if (side === '+' && after) locations.push({ file: after, number: newLine, text: line });
    if (side === '-' && (before || after)) locations.push({ file: before || after, number: oldLine, text: line });
    if (side === ' ' || side === '-') oldLine++;
    if (side === ' ' || side === '+') newLine++;
    if (locations.length >= 500) break;
  }
  return locations;
}

function mountCardDiffComment(host, changes, getInput, requestId) {
  const rows = cardDiffLocations(changes.diff, changes.files);
  if (!rows.length) return;
  const controls = document.createElement('div');
  controls.className = 'review-controls';
  controls.innerHTML = '<label>검토할 변경 줄<select></select></label><button type="button" class="ghost btn-sm">줄에 코멘트 달기</button>';
  const select = controls.querySelector('select');
  for (const [index, line] of rows.entries()) select.add(new Option(
    `${line.file}:${line.number} · ${line.text.slice(0, 80)}`, String(index)));
  controls.querySelector('button').onclick = () => {
    const line = rows[Number(select.value)];
    if (!line) return;
    const input = getInput();
    if (!input) return;
    const header = `[변경 줄 검토 · 요청 ${requestId}] ${line.file}:${line.number}\n${line.text.slice(0, 300)}\n코멘트: `;
    const draft = [input.value.trimEnd(), header].filter(Boolean).join('\n\n');
    if (draft.length >= input.maxLength) { toast('기존 초안을 다듬은 뒤 코멘트를 추가해 주세요.'); input.focus(); return; }
    input.value = draft;
    input.focus();
    input.setSelectionRange(draft.length, draft.length);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  };
  host.append(controls);
}

function projectReplyHTML() {
  return `<section class="drw-sec pj-card-reply" data-project-reply aria-label="작업 대화">
    <h3 class="drw-lbl">작업 대화</h3>
    <div class="pj-card-reply-text" data-card-answer>최근 답변을 불러오는 중…</div>
    <div class="ums" data-card-recipient></div>
    <form class="pj-subchat" data-card-reply-form hidden>
      <div class="pj-subchat-bar"><textarea name="text" rows="2" required maxlength="12000" aria-label="작업 답장" placeholder="추가 요청을 입력하세요"></textarea></div>
      <div class="pj-card-reply-actions">
        <button class="primary btn-sm" type="submit" value="now" disabled>지금 전달</button>
        <button class="btn-sm" type="submit" value="after" disabled>현재 작업 후 전달</button>
      </div>
    </form>
    <div class="ums" role="status" data-card-reply-status></div>
    <div data-card-queued></div>
  </section>`;
}

function mountProjectReply(d, projectId, taskId, prepared) {
  const host = $('[data-project-reply]', d);
  const answer = $('[data-card-answer]', host);
  const form = $('[data-card-reply-form]', host);
  const input = form.elements.text;
  const [now, after] = form.querySelectorAll('button');
  const status = $('[data-card-reply-status]', host);
  const route = '/api/projects/task-reply';
  const query = new URLSearchParams({ projectId, taskId });
  const matches = r => r.projectId === projectId && r.taskId === taskId;
  let view, receipt, posting = false, loading = false, timer, error = '', revision = 0;
  const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  const waiting = $('[data-card-queued]', host);
  const target = $('[data-card-recipient]', host);
  const draftKey = () => 'ach.card-reply:' + JSON.stringify([projectId, taskId, view?.termId, view?.sessionId]);
  let lastAttempt;
  const remember = () => {
    if (!view) return;
    try {
      if (input.value || lastAttempt) sessionStorage.setItem(draftKey(), JSON.stringify({ value: input.value, lastAttempt }));
      else sessionStorage.removeItem(draftKey());
    } catch {}
  };
  input.addEventListener('input', remember);
  function restore() {
    let saved;
    try { saved = JSON.parse(sessionStorage.getItem(draftKey())); } catch {}
    input.value = saved?.value || '';
    lastAttempt = saved?.lastAttempt;
  }
  function confirmAttempt(r) {
    if (['accepted','queued','submitting','acknowledged'].includes(r.state) && input.value.trim() === lastAttempt.text) input.value = '';
    if (r.state !== 'uncertain') lastAttempt = undefined;
    remember();
  }
  function paintWaiting() {
    const items = view.receipts.filter(r => r.state === 'queued');
    const key = JSON.stringify(items.map(r => [r.requestId, r.preview]));
    if (waiting.dataset.key !== key) {
      waiting.dataset.key = key;
      waiting.innerHTML = items.map((r,i) =>
        `<div class="row"><span>${i+1}. ${esc(r.preview || '대기 중')}</span><button type="button" class="btn-sm" data-cancel-reply="${esc(r.requestId)}" aria-label="${esc('대기 답장 취소')} ${i+1}">대기 답장 취소</button></div>`).join('');
    }
    for (const button of waiting.querySelectorAll('button')) button.disabled = posting;
  }
  waiting.onclick = async event => {
    const requestId = event.target.closest('[data-cancel-reply]')?.dataset.cancelReply;
    if (posting || !requestId) return;
    posting = true;
    revision++;
    error = '';
    paint();
    try {
      const r = await api(route, { method: 'POST', requireOk: true, body: {
        projectId, taskId, requestId, mode: 'cancel', termId: view.termId, sessionId: view.sessionId,
      } });
      if (!matches(r) || r.requestId !== requestId || r.state !== 'skipped') throw new Error('취소 여부를 확인하지 못했습니다.');
      receipt = r;
      view.receipts = view.receipts.map(item => item.requestId === requestId ? r : item);
    } catch (failure) { error = failure.message; }
    finally {
      posting = false;
      paint();
      void sync();
    }
  };
  let answerRows = new Map();
  function paintAnswers() {
    const replies = (view.answers || view.messages || []).filter(message => message.role === 'assistant').reverse();
    if (!replies.length) {
      answerRows.clear();
      setText(answer, '아직 확인된 답변이 없습니다.');
      return;
    }
    if (!answerRows.size) answer.replaceChildren();
    const next = new Map();
    for (const [index, reply] of replies.entries()) {
      const text = reply.text + (reply.truncated ? '…' : '');
      const key = JSON.stringify([view.termId, view.sessionId, reply.requestId || [index, text]]);
      let row = answerRows.get(key);
      if (!row) {
        row = document.createElement('div');
        row.className = 'pj-card-reply-answer';
        const details = document.createElement('details');
        const summary = document.createElement('summary');
        summary.textContent = '수정 전후 비교';
        const result = document.createElement('div');
        result.setAttribute('role', 'status');
        details.append(summary, result);
        const scope = { requestId: reply.requestId, termId: view.termId || '', sessionId: view.sessionId || '' };
        let loaded = false;
        details.ontoggle = async () => {
          if (!details.open || loaded) return;
          loaded = true;
          if (!scope.requestId) {
            result.textContent = '이 요청은 수정 전후를 비교할 수 없습니다.';
            return;
          }
          result.textContent = '변경 내용을 불러오는 중…';
          try {
            const read = new URLSearchParams(query);
            for (const [name, value] of Object.entries(scope)) read.set(name, value);
            const changes = await api(`${route}?${read}`, { requireOk: true });
            if (changes.state !== 'available' || !changes.files.length) {
              result.textContent = changes.state === 'available' ? '변경된 파일이 없습니다.' : '이 요청은 수정 전후를 비교할 수 없습니다.';
              return;
            }
            result.textContent = '변경 파일';
            const list = document.createElement('ul');
            for (const file of changes.files) {
              const item = document.createElement('li');
              item.textContent = file;
              list.append(item);
            }
            const patch = document.createElement('pre');
            const viewDiff = diffMarkup(changes.diff);
            patch.innerHTML = viewDiff.html;
            const label = document.createElement('h4');
            label.innerHTML = '변경 내용 ' + viewDiff.counts;
            result.parentElement.append(list, label, patch);
            mountCardDiffComment(result.parentElement, changes, () => {
              if (view?.canSend || view?.canDefer) return input;
              const followup = $('[data-project-improvement]', d);
              if (followup) followup.open = true;
              return followup?.querySelector('textarea') || input;
            }, scope.requestId);
          } catch (failure) {
            loaded = false;
            result.textContent = failure.message;
          }
        };
        row.append(document.createElement('small'), document.createElement('div'), details);
      }
      const request = reply.requestId && view.receipts.find(r => r.requestId === reply.requestId);
      row.firstChild.hidden = !request?.preview;
      setText(row.firstChild, request?.preview || '');
      setText(row.children[1], text);
      next.set(key, row);
    }
    for (const [key, row] of answerRows) if (!next.has(key)) row.remove();
    for (const [index, row] of [...next.values()].entries()) {
      if (answer.children[index] !== row) answer.insertBefore(row, answer.children[index] || null);
    }
    answerRows = next;
  }
  function paint() {
    now.disabled = posting || !view?.canSend;
    after.disabled = posting || !view?.canDefer;
    if (view) {
      paintAnswers();
      paintWaiting();
      const preferred = !!view.canSend && !$('#subChatSend',d)?.classList.contains('primary');
      now.classList.toggle('primary', preferred);
      const resume = $('[data-start-task]',d);
      if (resume && !resume.hasAttribute('data-open-task-api') && $('[data-drw-stage="doing"].on',d)) resume.classList.toggle('primary', !preferred);
      form.hidden = !view.canSend && !view.canDefer && !input.value;
      const dest = view.termId ? `#${view.termId}` : view.sessionId?.slice(-8);
      setText(target, form.hidden ? '' : ['받는 사람', view.agent && projectApiName(view.agent), dest].filter(Boolean).join(' · '));
    }
    const answered = receipt?.requestId && view?.answers?.some(r => r.requestId === receipt.requestId);
    const label = {
      accepted: answered ? 'Hub 접수 · 답변 도착' : view?.termId ? 'Hub 접수 · CLI 전달' : 'Hub 접수', queued: receipt?.slotWait ? '빈자리 대기 · 자동 전달 예정' : '현재 작업 후 전달 대기', submitting: '전달 중…',
      uncertain: 'Hub 접수 · CLI 전달 상태 미확인', 'not-sent': '전달 실패', failed: '실행 실패',
      skipped: '전달 취소', acknowledged: '상태 확인됨',
    }[receipt?.state];
    const run = { busy: '실행 중', working: '실행 중', waiting: '입력 대기', failed: '실행 실패' }[view?.status];
    const state = error || (lastAttempt && '접수 확인 중 · 같은 내용은 확인 후 다시 보내세요.') || label || (view && !view.canSend ? '답장할 수 있는 실행 세션이 없습니다.' : '');
    setText(status, [...new Set([run, posting ? '접수 요청 중…' : state,
      !posting && !error && receipt?.error].filter(Boolean))].join(' · '));
  }
  async function sync() {
    if (!host.isConnected || posting || loading) return;
    clearTimeout(timer);
    loading = true;
    const readRevision = revision;
    try {
      const result = await api(`${route}?${query}`, { requireOk: true });
      if (!host.isConnected || posting || revision !== readRevision || !matches(result)) return;
      const changed = !view || view.termId !== result.termId || view.sessionId !== result.sessionId;
      if (changed) { receipt = null; error = ''; }
      view = result;
      result.receipts ||= [];
      if (changed) restore();
      if (prepared) {
        const { text, termId, sessionId } = prepared;
        prepared = null;
        const same = sessionId ? sessionId === view.sessionId : termId && String(termId) === view.termId;
        if (!same || !view.canSend) error = '기록만 저장했습니다. 현재 작업자를 다시 확인하세요.';
        else if (input.value || lastAttempt) error = '기존 답장 초안을 보존했습니다. 변경된 지시는 작업 기록에서 확인하세요.';
        else {
          input.value = text;
          remember();
          form.hidden = false;
          input.focus();
        }
      }
      const current = result.receipts.find(r => r.requestId === (lastAttempt?.requestId || receipt?.requestId));
      if (current && lastAttempt) { confirmAttempt(current); error = ''; }
      // A pending receipt disappears when its queue entry is removed.
      const settled = receipt && !['queued', 'submitting'].includes(receipt.state);
      receipt = current || (settled ? receipt : result.receipts.at(-1));
      paint();
    } catch (failure) {
      if (!view) setText(answer, failure.message);
    } finally {
      loading = false;
      if (host.isConnected) timer = setTimeout(sync, 1800);
    }
  }
  host.onProjectReply = event => {
    if (matches(event) && (!view || (event.termId === view.termId && (!view.sessionId || event.sessionId === view.sessionId)))) void sync();
  };
  form.onsubmit = async event => {
    event.preventDefault();
    const mode = event.submitter?.value || 'now';
    const text = input.value.trim();
    if (posting || !text || !(mode === 'after' ? view?.canDefer : view?.canSend)) return;
    if (lastAttempt && !await confirmHubMessage('이전 답장 접수 여부를 확인할 수 없습니다. 중복 전달될 수 있습니다. 계속할까요?')) return;
    const requestId = lastAttempt?.text === text ? lastAttempt.requestId : newTaskId();
    lastAttempt = { requestId, text };
    remember();
    posting = true;
    revision++;
    error = '';
    paint();
    try {
      const r = await api(route, { method: 'POST', body: { projectId, taskId, requestId, mode, text, termId: view.termId, sessionId: view.sessionId } });
      if (!matches(r) || r.requestId !== requestId) throw new Error('접수 상태를 확인하지 못했습니다.');
      receipt = r;
      confirmAttempt(r);
    } catch (failure) {
      error = failure.message;
    } finally {
      posting = false;
      paint();
      void sync();
    }
  };
  void sync();
}
