function artifactReviewApi(url) {
  const endpoint = new URL(url, location.href);
  if (endpoint.origin !== location.origin || endpoint.pathname !== '/api/artifact-file') return null;
  endpoint.pathname = '/api/artifact-reviews';
  return (id, version) => {
    const out = new URL(endpoint);
    if (id) out.searchParams.set('id', id);
    if (version) out.searchParams.set('version', version);
    return out.href;
  };
}

function updateArtifactReview(endpoint, operation, id, input = {}) {
  return api(endpoint(id), { method: 'POST', body: { ...input, operation }, requireOk: true });
}

async function sendTrackedArtifactReview(url, target, message, comment, send, parentId) {
  const endpoint = artifactReviewApi(url);
  if (!endpoint || !target) return send(message);
  const term = target.kind === 'term' && state.terms.find(t => String(t.id) === String(target.id));
  const sid = term ? resolveTermSessionId(term) : target.kind === 'recent' ? String(target.id) : '';
  const { review } = await updateArtifactReview(endpoint, 'create', '', {
    comment, message, parentId,
    targetSid: sid,
    targetLabel: term ? termLabel(term) : recentSession(sid)?.title,
    targetTerm: target.kind === 'term' ? String(target.id) : '',
  }).catch(error => { throw Object.assign(error, { delivery: 'not-sent' }); });
  try {
    await send(`${message}\n\nReview-ID: ${review.id}`);
  } catch (error) {
    if (error.delivery === 'not-sent') await updateArtifactReview(endpoint, 'discard', review.id).catch(() => {});
    else await updateArtifactReview(endpoint, 'uncertain', review.id).catch(() => {});
    throw error;
  }
  await updateArtifactReview(endpoint, 'sent', review.id)
    .catch(error => toast(error.message, 6000, 'danger'));
}

function reviewDestination(row) {
  const term = state.terms.find(t => t.exited === null && (
    row.targetSid && resolveTermSessionId(t) === row.targetSid ||
    String(t.id) === row.targetTerm && !(t.startedAt > row.createdAt) && (!row.targetSid || !resolveTermSessionId(t))
  ));
  const recent = row.targetSid && (recentSession(row.targetSid) || row.resume);
  const label = term ? termLabel(term) : recent?.title || row.targetLabel || row.targetSid || ('t:' + row.targetTerm);
  return { term, recent, label };
}

function reviewMedia(endpoint, row, version, title) {
  const src = new URL(endpoint(row.id, version));
  const region = row.region;
  let media;
  if (row.kind === 'image') {
    const box = region?.rect;
    const marker = box ? `<span class="review-image-box" style="left:${box[0]}%;top:${box[1]}%;width:${box[2]}%;height:${box[3]}%"></span>` : '';
    media = `<div class="review-image-pane"><span class="review-image-wrap"><img loading="lazy" src="${esc(src.href)}" alt="${title}">${marker}</span></div>`;
  } else {
    if (region?.point && !region.selector && version === 'after') {
      title += ' · 지정 요소를 확인할 수 없습니다';
    } else if (region) {
      src.searchParams.set('focus', '1');
      src.hash = region.selector || 'review-' + row.id;
      if (!region.selector) title += ' · 원래 지정 위치';
    }
    media = `<iframe loading="lazy" sandbox="" src="${esc(src.href)}" title="${title}"></iframe>`;
  }
  return `<figure><figcaption>${title}</figcaption>${media}</figure>`;
}

function openArtifactReviews(url, item, target, resume) {
  const endpoint = artifactReviewApi(url);
  if (!endpoint) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'dlg artifact-preview';
  dialog.innerHTML = `<div class="box wide aview"><div class="artifact-preview-head"><b>영역 코멘트 이력</b>
    <button type="button" data-reload-review>새로고침</button><button type="button" data-close-review>닫기</button></div>
    <p role="status" data-review-error></p><div class="avbody" data-review-list></div></div>`;
  document.body.append(dialog);
  dialog.onclose = () => dialog.remove();
  $('[data-close-review]', dialog).onclick = () => dialog.close();
  const list = $('[data-review-list]', dialog), status = $('[data-review-error]', dialog);
  let signature, waiting = false, loading = false;
  async function load() {
    const { items } = await api(endpoint(), { requireOk: true });
    if (!dialog.open) return;
    const next = JSON.stringify([items.map(({ id, state }) => [id, state]), state.terms.map(t => [t.id, t.exited, t.sessionId])]);
    waiting = items.some(row => ['pending', 'uncertain'].includes(row.state));
    if (next === signature) return;
    signature = next;
    const opened = [...list.querySelectorAll('details[open]')].map(row => row.id);
    list.replaceChildren();
    const visible = items.filter(row => !['draft','discarded'].includes(row.state));
    for (const [index,row] of visible.entries()) {
      const details = document.createElement('details');
      details.id = `review-${row.id}`;
      details.open = opened.includes(details.id) || (!opened.length && !list.childElementCount);
      const ready = ['ready', 'done'].includes(row.state);
      const label = row.state === 'done' ? '완료됨' : ready ? '수정본 확인' :
        row.state === 'uncertain' ? '전달 여부 확인 필요' : '수정본 대기 중';
      const dest = reviewDestination(row);
      const alternatives = state.terms.filter(t => t.exited === null && t.agent);
      details.innerHTML = `<summary><strong>요청 #${visible.length-index}</strong> · ${esc(row.comment)} · ${label}</summary>
        <div class="artifact-review-pair">${reviewMedia(endpoint, row, 'before', '수정 전')}${ready ? reviewMedia(endpoint, row, 'after', '수정 후') : ''}</div>
        <div class="row">${!ready ? '<button type="button" data-review-op="capture">현재 파일을 수정본으로 선택</button>' : ''}
        ${row.state === 'ready' ? '<button type="button" data-review-op="complete">완료</button>' : ''}
        ${ready ? `<span>원래 세션 · ${esc(dest.label)}</span>
        ${dest.term || dest.recent && !dest.recent.ideOnly && ['claude','codex','agy'].includes(dest.recent.agent) ? `<button type="button" data-review-op="retry">${dest.term ? '다시 수정' : '원래 세션 이어하기'}</button>` : ''}
        ${!dest.term && alternatives.length ? `<select aria-label="다른 세션 선택"><option value="">다른 세션 선택</option>${alternatives.map(t => `<option value="${esc(t.id)}">${esc(termLabel(t))}</option>`).join('')}</select><button type="button" data-review-op="redirect" disabled>선택한 세션으로 보내기</button>` : ''}` : ''}</div>`;
      const picker = details.querySelector('select');
      const focusImages = () => {
        if (!details.open) return;
        for (const mark of details.querySelectorAll('.review-image-box')) {
          const pane = mark.closest('.review-image-pane');
          pane.scrollLeft = mark.offsetLeft + (mark.offsetWidth - pane.clientWidth) / 2;
          pane.scrollTop = mark.offsetTop + (mark.offsetHeight - pane.clientHeight) / 2;
        }
      };
      details.addEventListener('load', focusImages, true);
      details.addEventListener('toggle', focusImages);
      if (picker) picker.onchange = () => { details.querySelector('[data-review-op="redirect"]').disabled = !picker.value; };
      details.addEventListener('click', async event => {
        const button = event.target.closest('[data-review-op]');
        if (!button || loading) return;
        loading = true;
        button.disabled = true;
        status.textContent = '';
        try {
          if (['retry', 'redirect'].includes(button.dataset.reviewOp)) {
            const original = reviewDestination(row);
            let term = original.term;
            if (button.dataset.reviewOp === 'redirect') {
              term = state.terms.find(t => String(t.id) === picker.value && t.exited === null && t.agent);
            } else if (!term && !dest.term && original.recent) {
              const r = original.recent;
              term = await api('/api/term/new', { method: 'POST', body: { kind: r.agent, cwd: r.cwd, resume: row.targetSid }, requireOk: true });
              if (term.id) await refreshOverview();
            }
            if (!term?.id) { signature = null; await load(); throw new Error('세션 상태가 변경되었습니다. 보낼 세션을 확인해 주세요.'); }
            const destination = { kind: 'term', id: term.id };
            await sendTrackedArtifactReview(url, destination, row.message, row.comment,
              text => sendArtifactReviewToTerm(term.id, text, true), row.id);
          } else await updateArtifactReview(endpoint, button.dataset.reviewOp, row.id);
          await load();
        } catch (error) { status.textContent = error.message; }
        finally { loading = false; button.disabled = false; }
      });
      list.append(details);
    }
    if (!list.childElementCount) {
      list.innerHTML = '<div class="empty">보낸 영역 코멘트가 없습니다.<br><button class="btn-sm">영역 선택하러 돌아가기</button></div>';
      $('button',list).onclick = () => { dialog.close(); resume?.(); };
    }
  }
  const refresh = async () => {
    if (loading) return;
    loading = true;
    try { await load(); }
    catch (error) { status.textContent = error.message; }
    finally { loading = false; }
  };
  $('[data-reload-review]', dialog).onclick = refresh;
  dialog.showModal();
  const timer = setInterval(() => { if (waiting && !document.hidden) void refresh(); }, 5000);
  dialog.addEventListener('close', () => clearInterval(timer), { once: true });
  void refresh();
}

async function sendArtifactReviewToTerm(id, text, waitForReady = false) {
  const result = await api('/api/term/send', { method: 'POST', body: { id, text, submit: true, waitForReady } });
  if (!result.ok) throw Object.assign(new Error(result.error || '터미널 입력을 확인하지 못했습니다.'), { delivery: result.delivery });
}
