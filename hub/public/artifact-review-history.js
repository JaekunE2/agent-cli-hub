function artifactReviewFile(url) {
  const file = new URL(url, location.href);
  const base = typeof hubRelayPrefix === 'string' ? hubRelayPrefix : '';
  if (file.origin !== location.origin || (file.pathname !== '/api/artifact-file' && file.pathname !== base + '/api/artifact-file')) return null;
  file.pathname = base + '/api/artifact-file';
  return file;
}

function artifactReviewApi(url) {
  const endpoint = artifactReviewFile(url);
  if (!endpoint) return null;
  endpoint.pathname = endpoint.pathname.replace(/artifact-file$/, 'artifact-reviews');
  return (id, version) => {
    const out = new URL(endpoint);
    if (id) out.searchParams.set('id', id);
    if (version) out.searchParams.set('version', version);
    return out.href;
  };
}

async function updateArtifactReview(endpoint, operation, id, input = {}) {
  const replayable = id && ['sent', 'discard', 'uncertain'].includes(operation);
  const apply = () => api(endpoint(id), { method: 'POST', body: { ...input, operation }, requireOk: true,
    signal: AbortSignal.timeout(replayable ? 10000 : 30000) });
  try { return await apply(); }
  catch (error) {
    if (!replayable || (error.status && error.status < 500 && error.status !== 408)) throw error;
    return apply();
  }
}

async function sendTrackedArtifactReview(url, target, message, comment, send, parentId) {
  const endpoint = artifactReviewApi(url);
  if (!endpoint || !target) return send(message);
  const term = artifactTermFor(target);
  if (target.kind === 'term' && !term) throw artifactTargetChanged();
  const sid = term ? resolveTermSessionId(term) : target.kind === 'recent' ? String(target.id) : '';
  const { review } = await updateArtifactReview(endpoint, 'create', '', {
    comment, message, parentId,
    targetSid: sid, expectedStartedAt: target.startedAt,
    targetLabel: term ? termLabel(term) : recentSession(sid)?.title,
    targetTerm: target.kind === 'term' ? String(target.id) : '',
  }).catch(error => { throw Object.assign(error, { delivery: 'not-sent' }); });
  if (!review?.id) throw Object.assign(new Error('코멘트 이력을 저장하지 못했습니다.'), {delivery:'not-sent'});
  let result;
  try {
    if (term && !artifactTermFor(target)) throw artifactTargetChanged();
    result = await send(`${message}\n\nReview-ID: ${review.id}`);
  } catch (error) {
    if (error.delivery === 'not-sent') await updateArtifactReview(endpoint, 'discard', review.id).catch(() => {});
    else await updateArtifactReview(endpoint, 'uncertain', review.id).catch(() => {});
    throw error;
  }
  await updateArtifactReview(endpoint, 'sent', review.id)
    .catch(() => toast('요청은 접수됐지만 이력 저장을 확인하지 못했습니다. 다시 보내기 전에 대화를 확인하세요.', 6000, 'danger'));
  return result;
}

function reviewDestination(row) {
  const active = state.terms.filter(t => t.exited === null && !t.restoring);
  const same = row.targetSid ? active.filter(t => resolveTermSessionId(t) === row.targetSid) : [];
  const term = row.targetTerm ? active.find(t => String(t.id) === String(row.targetTerm)
    && (row.targetStartedAt != null ? t.startedAt === row.targetStartedAt : !(t.startedAt > row.createdAt))
    && (!row.targetSid || same.includes(t))) : same.length === 1 ? same[0] : null;
  const recent = !same.length && row.targetSid && (recentSession(row.targetSid) || row.resume);
  const label = term ? 't:' + term.id + ' · ' + termLabel(term) : recent?.title || row.targetLabel || row.targetSid || ('t:' + row.targetTerm);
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
  let uncertainParents, signature, terminalList, waiting = false, loading = false, submitting = false, revision = 0;
  async function load() {
    if (!dialog.open) return;
    const request = ++revision;
    const { items } = await api(endpoint(), { requireOk:true, signal:AbortSignal.timeout(15000) });
    if (!dialog.open || request !== revision) return;
    const visible = items.filter(row => !['draft','discarded'].includes(row.state));
    const next = JSON.stringify(visible.map(({id,state})=>[id,state]));
    const terms = JSON.stringify(state.terms.map(t=>[t.id,t.exited,t.sessionId,t.startedAt,t.restoring]));
    uncertainParents = new Set(visible.filter(row => row.state === 'uncertain').map(row => row.parentId));
    waiting = visible.some(row => ['pending','uncertain'].includes(row.state));
    if (signature === next && terminalList === terms) return;
    const changed = terminalList !== terms;
    signature = next;
    terminalList = terms;
    const previous = new Map([...list.querySelectorAll('details')].map(el=>[el.id,el]));
    const first = previous.size === 0;
    if (first) list.replaceChildren();
    for (const [index,row] of visible.entries()) {
      const id = 'review-' + row.id;
      const old = previous.get(id);
      previous.delete(id);
      if (old?.dataset.state === row.state) {
        if (changed && old.open) old._updateReviewActions();
        continue;
      }
      const details = document.createElement('details');
      details.id = id;
      details.dataset.state = row.state;
      details.open = old?.open ?? (first && !index);
      const ready = ['ready', 'done'].includes(row.state);
      const label = row.state === 'done' ? '완료됨' : ready ? '수정본 확인' :
        row.state === 'uncertain' ? '전달 여부 확인 필요' : '수정본 대기 중';
      details.innerHTML = `<summary><strong>요청 #${visible.length-index}</strong> · ${esc(row.comment)} · ${label}</summary>`;
      const pair = document.createElement('div');
      pair.className = 'artifact-review-pair';
      const actions = document.createElement('div');
      actions.className = 'row';
      details.append(pair,actions);
      let dest, bound, alternatives, picker;
      details._updateReviewActions = () => {
        const selected = picker && alternatives.find(t => t.id === picker.value);
        dest = reviewDestination(row);
        bound = dest.term && artifactTermTarget(dest.term);
        alternatives = !bound && ready ? artifactRecipients().filter(t=>t.agent) : [];
        actions.innerHTML = `${!ready ? '<button type="button" data-review-op="capture">현재 파일을 수정본으로 선택</button>' : ''}
        ${row.state === 'ready' ? '<button type="button" data-review-op="complete">완료</button>' : ''}
        ${ready ? `<span>원래 세션 · ${esc(dest.label)}</span>
        ${dest.term || dest.recent && !dest.recent.ideOnly && ['claude','codex','agy'].includes(dest.recent.agent) ? `<button type="button" data-review-op="retry">${dest.term ? '다시 수정' : '원래 세션 이어하기'}</button>` : ''}
        ${!dest.term && alternatives.length ? `<select aria-label="다른 세션 선택"><option value="">다른 세션 선택</option>${alternatives.map(t => `<option value="${esc(t.id)}">t:${esc(t.id)} · ${esc(t.label)}</option>`).join('')}</select><button type="button" data-review-op="redirect" disabled>선택한 세션으로 보내기</button>` : ''}` : ''}`;
        picker = actions.querySelector('select');
        if (picker) {
          picker.onchange = () => { actions.querySelector('[data-review-op="redirect"]').disabled = !picker.value; };
          if (selected && artifactTermFor(selected)) { picker.value = selected.id; picker.onchange(); }
        }
      };
      const focusImages = () => {
        if (!details.open) return;
        for (const mark of details.querySelectorAll('.review-image-box')) {
          const pane = mark.closest('.review-image-pane');
          pane.scrollLeft = mark.offsetLeft + (mark.offsetWidth - pane.clientWidth) / 2;
          pane.scrollTop = mark.offsetTop + (mark.offsetHeight - pane.clientHeight) / 2;
        }
      };
      details.addEventListener('load', focusImages, true);
      const expand = () => {
        if (!details.open) {
          pair.replaceChildren();
          actions.replaceChildren();
          return;
        }
        if (pair.childElementCount) return;
        pair.innerHTML = `${reviewMedia(endpoint, row, 'before', '수정 전')}${ready ? reviewMedia(endpoint, row, 'after', '수정 후') : ''}`;
        details._updateReviewActions();
      };
      details.addEventListener('toggle',expand);
      expand();
      let unconfirmed = false;
      details.addEventListener('click', async event => {
        const button = event.target.closest('[data-review-op]');
        if (!button || button.disabled || submitting) return;
        submitting = true;
        revision++;
        button.disabled = true;
        if (picker) picker.disabled = true;
        let sending = false;
        const previousStatus = status.textContent;
        status.textContent = '처리 중…';
        try {
          if (['retry', 'redirect'].includes(button.dataset.reviewOp)) {
            if ((unconfirmed || uncertainParents.has(row.id)) &&
                !await confirmHubMessage('CLI가 이미 받았을 수 있습니다. 대화를 확인한 뒤 다시 전송할까요?')) {
              status.textContent = previousStatus;
              return;
            }
            if (!dialog.open) return;
            let destination = bound;
            if (button.dataset.reviewOp === 'redirect') {
              destination = alternatives.find(t => t.id === picker.value);
            } else if (!bound && dest.recent) {
              const {recent} = reviewDestination(row);
              if (!recent || recent.agent !== dest.recent.agent || recent.cwd !== dest.recent.cwd) throw artifactTargetChanged();
              const opened = await api('/api/term/new', { method: 'POST', body: { kind: recent.agent, cwd: recent.cwd, resume: row.targetSid }, requireOk: true });
              if (!opened?.id) throw artifactTargetChanged();
              destination = {...artifactTermTarget(opened),sessionId:row.targetSid};
              await refreshOverview();
            }
            if (!dialog.open) return;
            if (!artifactTermFor(destination)) throw artifactTargetChanged();
            sending = true;
            const result = await sendTrackedArtifactReview(url, destination, row.message, row.comment,
              text => sendArtifactReviewToTerm(destination, text), row.id);
            unconfirmed = false;
            status.textContent = result?.queued ? '전송 대기열에 추가했습니다.' : '세션에 보냈습니다';
          } else {
            await updateArtifactReview(endpoint, button.dataset.reviewOp, row.id);
            status.textContent = '';
          }
          await load().catch(error => {
            status.textContent = [status.textContent, error.message].filter(Boolean).join(' · ');
          });
        } catch (error) {
          const unknown = sending && error.delivery !== 'not-sent';
          if (unknown) unconfirmed = true;
          if (unknown || error.code === 'SESSION_CHANGED') await load().catch(() => {});
          status.textContent = unknown ? `전달 여부 확인 필요 · ${error.message}` : error.message;
        } finally {
          submitting = false;
          button.disabled = false;
          if (picker) picker.disabled = false;
        }
      });
      if (old) old.replaceWith(details);
      else list.insertBefore(details,list.children[index] || null);
    }
    for (const removed of previous.values()) removed.remove();
    if (!list.childElementCount) {
      list.innerHTML = '<div class="empty">보낸 영역 코멘트가 없습니다.<br><button class="btn-sm">영역 선택하러 돌아가기</button></div>';
      $('button',list).onclick = () => { dialog.close(); resume?.(); };
    }
  }
  const refresh = async () => {
    if (loading || submitting) return;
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

async function sendArtifactReviewToTerm(target, text, submit = true) {
  if (!artifactTermFor(target)) throw artifactTargetChanged();
  const {id, startedAt, sessionId} = target;
  const result = await api('/api/term/send', { method:'POST', requireOk:true, signal:AbortSignal.timeout(60000),
    body:{id,text,submit,clearDraft:false,expectedStartedAt:startedAt,expectedSessionId:sessionId,
      ...(submit && {waitForReady:true,queueIfBusy:true})} });
  if (!result?.ok || result.error) throw Object.assign(new Error(result?.error || '터미널 입력을 확인하지 못했습니다.'), { delivery: result?.delivery });
  return result;
}
