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
  const { review } = await updateArtifactReview(endpoint, 'create', '', {
    comment, message, parentId,
    targetSid: target.kind === 'recent' ? String(target.id) : '',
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

function openArtifactReviews(url, item, target) {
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
    const next = JSON.stringify(items.map(({ id, state }) => [id, state]));
    waiting = items.some(row => ['pending', 'uncertain'].includes(row.state));
    if (next === signature) return;
    signature = next;
    const opened = [...list.querySelectorAll('details[open]')].map(row => row.id);
    list.innerHTML = '';
    for (const row of items.filter(row => !['draft', 'discarded'].includes(row.state))) {
      const details = document.createElement('details');
      details.id = `review-${row.id}`;
      details.open = opened.includes(details.id) || (!opened.length && !list.childElementCount);
      const ready = ['ready', 'done'].includes(row.state);
      const label = row.state === 'done' ? '완료됨' : ready ? '수정본 확인' :
        row.state === 'uncertain' ? '전달 여부 확인 필요' : '수정본 대기 중';
      const media = (version, title) => {
        const src = esc(endpoint(row.id, version));
        return `<figure><figcaption>${title}</figcaption>${item.kind === 'image'
          ? `<img loading="lazy" src="${src}" alt="${title}">`
          : `<iframe loading="lazy" sandbox="" src="${src}" title="${title}"></iframe>`}</figure>`;
      };
      details.innerHTML = `<summary>${esc(row.comment)} · ${label}</summary>
        <div class="artifact-review-pair">${media('before', '수정 전')}${ready ? media('after', '수정 후') : ''}</div>
        <div class="row">${!ready ? '<button type="button" data-review-op="capture">현재 파일을 수정본으로 선택</button>' : ''}
        ${row.state === 'ready' ? '<button type="button" data-review-op="complete">완료</button>' : ''}
        ${ready && target ? '<button type="button" data-review-op="retry">다시 수정</button>' : ''}</div>`;
      details.addEventListener('click', async event => {
        const button = event.target.closest('[data-review-op]');
        if (!button || loading) return;
        loading = true;
        button.disabled = true;
        status.textContent = '';
        try {
          if (button.dataset.reviewOp === 'retry') {
            const term = currentReviewTerminal();
            const destination = term?.agent ? { kind: 'term', id: term.id } : target;
            await sendTrackedArtifactReview(url, destination, row.message, row.comment,
              text => term?.agent ? sendArtifactReviewToTerm(term.id, text) : sendAreaReviewInChat(text, destination), row.id);
          } else await updateArtifactReview(endpoint, button.dataset.reviewOp, row.id);
          await load();
        } catch (error) { status.textContent = error.message; }
        finally { loading = false; button.disabled = false; }
      });
      list.append(details);
    }
    if (!list.childElementCount) list.textContent = '보낸 영역 코멘트가 없습니다.';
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

async function sendArtifactReviewToTerm(id, text) {
  const result = await api('/api/term/send', { method: 'POST', body: { id, text, submit: true } });
  if (!result.ok) throw Object.assign(new Error(result.error || '터미널 입력을 확인하지 못했습니다.'), { delivery: result.delivery });
}
