function chatWorkOutcomeHTML(result) {
  if (!result?.checks.length) return '';
  const failed = [...result.checks.entries()].filter(([, check]) => check.failed);
  if (!failed.length) {
    const passed = [...new Set(result.checks.flatMap(check => check.passedNames || []))]
      .filter(name => !/^(?:\S+[\\/])?\S+\.(?:[cm]?[jt]sx?|py|cs|rs|go)$/.test(name)).slice(0, 2);
    return passed.length ? `<div class="chat-work-tested">
      <strong>테스트에서 확인된 동작</strong>
      <ul>${passed.map(name => `<li>${esc(name)}</li>`).join('')}</ul>
    </div>` : '';
  }
  return `<div class="chat-work-failure">
    <strong>실패한 검증</strong>
    <ul>${failed.slice(0, 2).map(([index, check]) => `<li>
      ${check.failureNames?.length ? `<ul>${check.failureNames.map((name, caseIndex) => {
        const diff = check.assertions?.[name];
        return `<li>${esc(name)}${diff ? ` <span class="muted">기대값 ${esc(diff.expected)} · 실제값 ${esc(diff.actual)}</span>` : ''}
          <button type="button" class="ghost btn-sm" data-work-fix="${index}" data-work-case="${caseIndex}">이 실패 수정 요청</button>
        </li>`;
      }).join('')}</ul>` : `<code>${esc(check.command)}</code>
        <button type="button" class="ghost btn-sm" data-work-fix="${index}">이 실패 수정 요청</button>`}
    </li>`).join('')}</ul>
    ${failed.length > 2 ? `<span>외 ${failed.length - 2}건은 변경 내역에 표시됩니다.</span>` : ''}
  </div>`;
}

function workFailureRequest(check, name) {
  const scenarios = (name ? [name] : check.failureNames || []).map(name => {
    const diff = check.assertions?.[name];
    return `- ${name}${diff ? ` (기대값 ${diff.expected}, 실제값 ${diff.actual})` : ''}`;
  });
  return [
    '아래 검증 실패를 재현해 사용자에게 문제가 되는 동작을 수정한 뒤 같은 검증을 다시 실행해 주세요.',
    `실패 명령: ${check.command}`,
    ...scenarios,
  ].join('\n');
}

function hubLineCounts(file) {
  if (file.binary) return '<small class="muted">바이너리</small>';
  if (!Number.isSafeInteger(file.added) || !Number.isSafeInteger(file.removed)) return '';
  const label='추가 '+file.added+'줄, 삭제 '+file.removed+'줄';
  return `<span class="diff-counts" title="${label}" aria-label="${label}"><b>+${file.added}</b> <b>−${file.removed}</b></span>`;
}

function chatWorkCardHTML(result, open) {
  if (!result) return '';
  const { files, checks } = result;
  const failed = checks.filter(check => check.failed).length;
  const completed = checks.length - failed;
  const testCount = checks.length === 1 ? checks[0].count : null;
  const status = failed ? '' : testCount ? `테스트 ${testCount}개 통과`
    : completed === 1 ? '검증 명령 완료' : completed ? `검증 완료 ${completed}건` : '';
  const known=files.filter(f=>Number.isSafeInteger(f.added)&&Number.isSafeInteger(f.removed));
  const partial=result.moreFiles || known.length!==files.length;
  const totals=known.reduce((sum,f)=>({added:sum.added+f.added,removed:sum.removed+f.removed}),{added:0,removed:0});
  const fileRows=files.map(file=>{
    const name=esc(file.path.split(/[\\/]/).pop());
    const path=esc(file.path);
    const tag=file.hasDiff?'button':'span';
    const attrs=file.hasDiff?`type="button" data-work-file="${path}" aria-label="${path} ${'변경 내용 보기'}"`:'';
    return `<${tag} class="chat-work-file${file.hasDiff?' ghost btn-sm':''}" ${attrs} title="${path}">
      <span><bdi>${name}</bdi><small>${path}</small></span>
      ${hubLineCounts(file) || (file.hasDiff||result.gitSnapshot?'<small>줄 수 미확인</small>':'<small>비교 기록 없음</small>')}
    </${tag}>`;
  }).join('');
  return `<details class="chat-work-card" data-work-result="${esc(result.id)}"${open ? ' open' : ''}>
    <summary${files.length?' data-turn-open-diff':''}><span class="chat-work-summary">
      <b>${files.length ? (result.gitSnapshot?'작업 중 Git 변경 · 파일 ':'이번 답변 · 파일 ')+files.length+'개'+(result.moreFiles?' 이상':'')+' 변경' : '검증 내역'}</b>
      ${known.length ? hubLineCounts(totals) : ''}
      ${partial ? '<small class="muted">'+(known.length?known.length+'개 기준':'줄 수 미확인')+'</small>' : ''}
      ${!files.length && status ? `<strong class="badge ok chat-work-verdict">${status}</strong>` : ''}
    </span></summary>
    <div class="chat-work-body">
      ${fileRows}
      ${files.filter(f=>f.hasDiff).length>1?'<button type="button" class="ghost btn-sm" data-work-batch>선택 파일 되돌리기</button>':''}
      ${result.moreFiles ? '<small>기록된 파일 20개만 표시합니다.</small>' : ''}
      ${result.moreChecks ? '<small>검증이 많아 일부 결과만 표시합니다.</small>' : ''}
      ${checks.map(check => `<div class="chat-work-check"><code>${esc(check.command)}</code>
        <span class="badge ${check.failed ? 'lim' : 'ok'}">${check.failed ? '실패' : check.count ? `테스트 ${check.count}개 통과` : '종료 코드 0'}</span>
        ${check.failureNames?.length ? `<span>${check.failureNames.map(esc).join(' · ')}</span>` : ''}</div>`).join('')}
    </div>
  </details>`;
}

function chatRegionStatuses(outcome) {
  const regionStatus = {
    outside: ['lim', '선택 영역 밖도 변경됨'],
    unchanged: ['lim', '선택 영역에 변경 없음'],
    size: ['lim', '이미지 크기가 변경됨'],
    inside: ['ok', '선택 영역 안에서만 변경됨'],
    unavailable: ['warn', '수정 후 이미지 비교 불가'],
  }[outcome.scope];
  const color = outcome.color === 'red' ? '빨간색' : '흑백';
  const colorStatus = outcome.colorCheck === true ? ['ok', `선택 영역의 ${color} 적용 확인`]
    : outcome.colorCheck === false ? ['lim', `선택 영역에 ${color} 조건을 충족하지 않는 픽셀이 있음`] : null;
  return [colorStatus, regionStatus].filter(Boolean);
}

function chatRegionOutcomeHTML(outcome) {
  if (!outcome) return '';
  const statuses = chatRegionStatuses(outcome);
  return `<div class="chat-work-outcome">
    ${outcome.thumbnail ? `<button class="ghost chat-work-image" type="button" data-work-image aria-label="수정된 이미지 확대">
      <img src="${esc(outcome.thumbnail)}" alt="수정된 이미지">
    </button>` : ''}
    <div class="chat-work-observations">${statuses.map(([tone, label]) =>
      `<strong class="badge ${tone}">${label}</strong>`).join('')}
      ${statuses.some(([tone]) => tone === 'lim') ? '<button type="button" class="ghost btn-sm" data-work-image-fix>이미지 수정 요청</button>' : ''}
      ${outcome.runId ? `<button type="button" class="ghost btn-sm" data-verification-run="${esc(outcome.runId)}">같은 조건으로 재검사</button>` : ''}
    </div>
  </div>`;
}

function regionFailureRequest(outcome) {
  const regions = (outcome.regions || []).map(({ x, y, w, h }) =>
    `- ${[x, y, w, h].map(value => (value * 100).toFixed(1)).join(', ')}`);
  return [
    '아래 이미지 검증 결과를 바탕으로 원래 요청대로 같은 파일을 수정해 주세요.',
    quotePath(outcome.item.abs || outcome.item.path),
    outcome.comment ? `원래 요청: ${outcome.comment}` : '',
    '선택 영역 (왼쪽%, 위%, 너비%, 높이%)',
    ...regions,
    ...chatRegionStatuses(outcome).filter(([tone]) => tone === 'lim').map(([, label]) => `- ${label}`),
  ].filter(Boolean).join('\n');
}

// Keep a small baseline in the browser that submitted the region edit.
const pendingRegionChecks = new Map();
const completedRegionChecks = new Map();
const reviewedImages = new WeakSet();
const regionTargetKey = target => `${target.kind}:${target.id}`;

function imagePixels(image) {
  const width = image.naturalWidth || image.width, height = image.naturalHeight || image.height;
  if (!width || !height || width * height > 4_000_000) return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(image, 0, 0);
  return ctx.getImageData(0, 0, width, height);
}

function regionPixelBoxes({ width, height }, regions) {
  return regions.map(({ x, y, w, h }) => {
    const left = Math.floor(x * width), top = Math.floor(y * height);
    return [left, top, Math.min(width, left + Math.max(1, Math.round(w * width))),
      Math.min(height, top + Math.max(1, Math.round(h * height)))];
  });
}

function regionPixelCheck(before, after, regions) {
  if (!after) return 'unavailable';
  if (before.width !== after.width || before.height !== after.height) return 'size';
  const { width, data } = before;
  const boxes = regionPixelBoxes(before, regions);
  let changed = false;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i] === after.data[i] && data[i + 1] === after.data[i + 1]
      && data[i + 2] === after.data[i + 2] && data[i + 3] === after.data[i + 3]) continue;
    const x = (i / 4) % width, y = Math.floor(i / 4 / width);
    if (!boxes.some(([l, t, r, b]) => x >= l && x < r && y >= t && y < b)) return 'outside';
    changed = true;
  }
  return changed ? 'inside' : 'unchanged';
}

function regionFingerprint(image, regions) {
  const { width, height, data } = image;
  const boxes = regionPixelBoxes(image, regions);
  let all = 2166136261, outside = all;
  const pixels = new Uint32Array(data.buffer, data.byteOffset, width * height);
  for (let i = 0; i < pixels.length; i++) {
    const x = i % width, y = Math.floor(i / width);
    all = Math.imul(all ^ pixels[i], 16777619);
    if (!boxes.some(([l, t, r, b]) => x >= l && x < r && y >= t && y < b)) {
      outside = Math.imul(outside ^ pixels[i], 16777619);
    }
  }
  return { width, height, all: all >>> 0, outside: outside >>> 0 };
}

async function saveVerification(input) {
  const { run } = await api('/api/transcript/verification', { method: 'POST', requireOk: true, body: input });
  return run;
}

function artifactGenerationHTML(run, full = false) {
  const id = run.generationRunId;
  if (!id || typeof id !== 'string') return '';
  const text = full ? esc(id).replaceAll('-', '-<wbr>') : esc(id.slice(0, 8));
  return `<span data-generation-run="${esc(id)}"><span>생성 실행</span> <code title="${esc(id)}">${text}</code></span>`;
}

function artifactEvidenceBadge(run) {
  if (!run) return '';
  const label = !run.current ? '새 버전 · 미검증'
    : run.status === 'pass' ? '검증 통과' : run.status === 'fail' ? '검증 실패' : '확인 불가';
  const tone = !run.current ? '' : run.status === 'pass' ? 'ok' : 'lim';
  return `<span class="badge ${tone}" data-evidence-tier="${esc(run.evidenceTier)}">${label}</span>${run.current ? artifactGenerationHTML(run) : ''}`;
}

function savedVerificationHTML(run) {
  if (run.current === false) return `<div class="chat-work-observations">${artifactEvidenceBadge(run)}
    <span>${esc(base(run.path))}</span>
    <button type="button" class="ghost btn-sm" data-verification-run="${esc(run.id)}">같은 조건으로 재검사</button></div>`;
  if (run.kind === 'image') {
    return chatRegionOutcomeHTML({ ...run.criteria, ...run.evidence, thumbnail: run.thumbnail, runId: run.id,
      item: { path: run.path, name: base(run.path), kind: 'image' } });
  }
  const heading = run.kind === 'html';
  const status = heading
    ? (run.evidence.outsideChanged ? '본문 제목 밖도 변경됨' : run.status === 'pass' ? '본문 제목 변경 확인' : '본문 제목이 기대값과 다름')
    : `요청 ${run.criteria.expected}개 · 실제 ${run.evidence.actual}개`;
  return `<div class="chat-work-observations"><strong class="badge ${run.status === 'pass' ? 'ok' : 'lim'}">${status}</strong>
    ${artifactGenerationHTML(run)}${heading ? `<span>${esc(run.evidence.actual)}</span>` : ''}
    ${run.status === 'fail' ? `<button type="button" class="ghost btn-sm" data-verify-fix="${esc(run.id)}">${heading ? '제목 수정 요청' : '데이터 수정 요청'}</button>` : ''}
    <button type="button" class="ghost btn-sm" data-verification-run="${esc(run.id)}">같은 조건으로 재검사</button></div>`;
}

function verificationHistoryHTML(runs) {
  return runs.length ? `<details class="chat-work-card"><summary>검증 실행 이력</summary><ul>
    ${runs.map(run => `<li>${esc(new Date(run.createdAt).toLocaleString(uiLocale()))} · ${esc(base(run.path))}
      · ${run.status === 'pass' ? '통과' : run.status === 'fail' ? '실패' : '확인 불가'}
      ${run.current === false ? ' · 이전 검증' : ''}${run.failureOrigin === 'introduced' ? ' · 새로 발생' : run.failureOrigin === 'pre_existing' ? ' · 기존 실패' : ''}
      ${artifactGenerationHTML(run, true)}
      ${run.contentSha256 ? `<code title="SHA-256 ${esc(run.contentSha256)}">${esc(run.contentSha256.slice(0, 10))}</code>` : ''}
      ${typeof run.version === 'string' && run.version ? `<code title="${esc(run.version)}">${esc(run.version.slice(1, -1).split('-')[0])} B</code>` : ''}</li>`).join('')}
  </ul></details>` : '';
}

async function rerunSavedVerification(run) {
  const url = artUrl(run.sid, run.path);
  const headers = run.kind === 'data' ? { Range: 'bytes=0-65535' } : {};
  const response = await fetch(url, { headers, cache: 'no-store', signal: AbortSignal.timeout(6500) });
  if (!response.ok) throw new Error('검사 대상 파일을 열 수 없습니다.');
  const version = response.headers.get('etag');
  let evidence, thumbnail;
  if (run.kind === 'data') {
    const text = await readCompleteArtifactData(response);
    const actual = text === null ? null : artifactDataCount(text, run.path.split('.').at(-1).toLowerCase());
    if (actual === null) throw new Error('데이터 전체를 검사할 수 없습니다.');
    evidence = { actual };
  } else if (run.kind === 'html') {
    evidence = await readHeadingVerification(response);
    if (!evidence) throw new Error('본문 제목 하나가 있는 HTML만 확인할 수 있습니다.');
  } else {
    const bitmap = await createImageBitmap(await response.blob());
    try {
      const image = imagePixels(bitmap);
      const { baseline, regions, color } = run.criteria;
      const next = image && regionFingerprint(image, regions);
      const scope = !next || !baseline ? 'unavailable'
        : next.width !== baseline.width || next.height !== baseline.height ? 'size'
        : next.outside !== baseline.outside ? 'outside' : next.all === baseline.all ? 'unchanged' : 'inside';
      evidence = { scope, ...(image && color && { colorCheck: regionColorCheck(image, regions, color) }) };
      thumbnail = regionThumbnail(bitmap);
    } finally { bitmap.close(); }
  }
  return saveVerification({ sid: run.sid, at: run.at, stamp: run.stamp, kind: run.kind, path: run.path,
    version, criteria: run.criteria, evidence, thumbnail, previousId: run.id });
}

function requestedRegionColor(comment) {
  const text = String(comment || '').trim().toLowerCase().replace(/[.!?]+$/, '');
  const ko = /^(?:(?:여기|이\s*부분|선택\s*영역)(?:만|을)?\s*)?(빨갛게|빨간색으로|흑백으로|회색조로)\s*(?:변경|수정|바꿔|칠해|만들어)?\s*(?:해\s*)?(?:\s*주(?:세|십시)요|\s*줘)?$/.exec(text)?.[1];
  if (ko) return /^빨/.test(ko) ? 'red' : 'grayscale';
  const en = /^(?:please\s+)?(?:make|turn|color|fill|convert)\s+(?:(?:just|only)\s+)?(?:this|it|(?:the\s+)?(?:selected\s+)?(?:region|area|selection))\s+(?:to\s+|with\s+)?(red|grayscale|greyscale|black and white)$/.exec(text)?.[1];
  return en ? (en === 'red' ? 'red' : 'grayscale') : '';
}

function regionColorCheck(image, regions, color) {
  const { width, data } = image;
  let visible = false;
  for (const [left, top, right, bottom] of regionPixelBoxes(image, regions)) {
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        const i = (y * width + x) * 4;
        if (data[i + 3] === 0) continue;
        visible = true;
        const r = data[i], g = data[i + 1], b = data[i + 2];
        if (color === 'red' ? r < 24 || Math.max(g, b) > r * 0.8
          : Math.max(r, g, b) - Math.min(r, g, b) > 4) return false;
      }
    }
  }
  return visible;
}

function regionThumbnail(bitmap) {
  const ratio = Math.min(1, 320 / bitmap.width, 160 / bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
  canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL();
}

async function sendWithRegionCheck(image, item, regions, target, text, send, comment) {
  if (!target) return send();
  const heading = item.kind === 'html' && typeof requestedReportHeading === 'function' && requestedReportHeading(comment);
  if (!heading && (item.kind !== 'image' || !/\.png$/i.test(item.path) || !regions?.length
    || regions.length > 16 || image.tagName !== 'IMG' || !image.naturalWidth)) return send();
  const url = artifactReviewFile(image.src);
  if (!url) return send();
  const key = regionTargetKey(target);
  const previous = pendingRegionChecks.get(key);
  // Replies to overlapping edits cannot establish which request changed a pixel.
  const overlapping = previous?.item.path === item.path;
  let before;
  let html;
  if (heading) {
    if (overlapping) return send();
    try {
      const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(4000) });
      const original = await readHeadingVerification(res);
      if (original) html = { expected: heading, outside: original.outside };
    } catch {}
    if (!html) return send();
  } else if (!overlapping) {
    try {
      if (reviewedImages.has(image)) {
        const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(4000) });
        if (res.ok) {
          const bitmap = await createImageBitmap(await res.blob());
          try { before = imagePixels(bitmap); }
          finally { bitmap.close(); }
        }
      } else before = imagePixels(image);
    } catch {}
    if (!before) return send();
  }
  const entry = { before, html, url, item, regions, comment, color: requestedRegionColor(comment), text: text.trim(), sentAt: Date.now() };
  if (!pendingRegionChecks.has(key) && pendingRegionChecks.size >= 4) {
    pendingRegionChecks.delete(pendingRegionChecks.keys().next().value);
  }
  pendingRegionChecks.set(key, entry);
  try {
    const result = await send();
    reviewedImages.add(image);
    return result;
  } catch (error) {
    if (pendingRegionChecks.get(key) === entry) {
      if (previous) {
        previous.check = null;
        pendingRegionChecks.set(key, previous);
      } else pendingRegionChecks.delete(key);
    }
    throw error;
  }
}

function observedRegionCheck(sid, message, index) {
  return completedRegionChecks.get(JSON.stringify([sid, message.ts, index]));
}

async function settleRegionCheck(target, sid, messages, base, persistent = false) {
  const key = regionTargetKey(target), entry = pendingRegionChecks.get(key);
  if (!entry || !messages.length) return '';
  if (Date.now() - entry.sentAt > 30 * 60_000) { pendingRegionChecks.delete(key); return ''; }
  const user = messages.findLastIndex(m => m.role === 'user');
  const sentAt = Date.parse(messages[user]?.ts);
  if (user < 0 || messages[user].text.trim() !== entry.text || !(sentAt >= entry.sentAt - 1000)) return '';
  const answer = messages.findLastIndex(m => m.role === 'assistant' && !String(m.text).startsWith('⚙'));
  if (answer <= user) return '';
  const resultKey = JSON.stringify([sid, messages[answer].ts, base + answer]);
  entry.check ||= (async () => {
    if (entry.html) {
      try {
        const res = await fetch(entry.url, { cache: 'no-store', signal: AbortSignal.timeout(4000) });
        const evidence = await readHeadingVerification(res);
        if (persistent && evidence && pendingRegionChecks.get(key) === entry) await saveVerification({ sid, at: base + answer,
          stamp: messages[answer].ts, kind: 'html', path: entry.item.path, version: res.headers.get('etag'), criteria: entry.html, evidence });
      } catch (error) { toast(error.message); }
      if (pendingRegionChecks.get(key) === entry) pendingRegionChecks.delete(key);
      return '';
    }
    const observation = {
      item: entry.item, url: entry.url.href, regions: entry.regions, comment: entry.comment, scope: 'unavailable', color: entry.color,
    };
    try {
      const res = await fetch(entry.url, { cache: 'no-store', signal: AbortSignal.timeout(4000) });
      if (res.ok) {
        observation.version = res.headers.get('etag');
        const bitmap = await createImageBitmap(await res.blob());
        try {
          const after = imagePixels(bitmap);
          if (entry.before) observation.scope = regionPixelCheck(entry.before, after, entry.regions);
          if (entry.color && ['inside', 'outside', 'unchanged'].includes(observation.scope)) {
            observation.colorCheck = regionColorCheck(after, entry.regions, entry.color);
          }
          observation.thumbnail = regionThumbnail(bitmap);
        }
        finally { bitmap.close(); }
      }
    } catch {}
    if (pendingRegionChecks.get(key) !== entry) return '';
    if (persistent && observation.version) {
      try {
        const run = await saveVerification({ sid, at: base + answer, stamp: messages[answer].ts,
          kind: 'image', path: entry.item.path, version: observation.version, thumbnail: observation.thumbnail,
          criteria: { regions: entry.regions, color: entry.color, comment: entry.comment,
            baseline: entry.before ? regionFingerprint(entry.before, entry.regions) : null },
          evidence: { scope: observation.scope, colorCheck: observation.colorCheck } });
        observation.runId = run.id;
      } catch (error) { toast(error.message); }
    }
    if (pendingRegionChecks.get(key) === entry) pendingRegionChecks.delete(key);
    if (completedRegionChecks.size >= 40) completedRegionChecks.delete(completedRegionChecks.keys().next().value);
    completedRegionChecks.set(resultKey, observation);
    return observation;
  })();
  return entry.check;
}

// Only reverse complete hunks at the recorded lines. Keep edits elsewhere intact.
function reverseWorkPatch(content, patch, selected = null) {
  if (!patch || typeof content !== 'string' || /[\0\ufffd]|\r(?!\n)/.test(content)) return null;
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  if (eol === '\r\n' && /(^|[^\r])\n/.test(content)) return null;
  const bom = content.startsWith('\ufeff') ? '\ufeff' : '';
  const rows = content.slice(bom.length).split(eol);
  const ending = content.endsWith(eol) ? eol : '';
  if (ending) rows.pop();
  const hunks = [];
  for (const group of patch.replaceAll('\r\n','\n').replace(/\n+$/, '').split(/\n{2,}/)) {
    const lines = group.split('\n');
    let end = 0, delta = 0;
    for (let i = 0; i < lines.length;) {
      const header = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(lines[i++]);
      if (!header || !+header[1] || !+header[3]) return null;
      const at = +header[3] - 1, before = [], after = [];
      while (i < lines.length && !lines[i].startsWith('@@ ')) {
        const line = lines[i++];
        if (!/^[ +\-]/.test(line)) return null;
        if (line[0] !== '+') before.push(line.slice(1));
        if (line[0] !== '-') after.push(line.slice(1));
      }
      const start = +header[1] - (before.length ? 1 : 0);
      if (start + delta !== at || at < end || !after.some(line => line.trim()) || before.length !== Number(header[2] ?? 1) ||
          after.length !== Number(header[4] ?? 1)) return null;
      delta += after.length - before.length;
      end = at + after.length;
      hunks.push({at, before, after});
    }
  }
  if (selected != null && (/\n{2,}/.test(patch.trimEnd()) || !hunks[selected])) return null;
  for (const {at, before, after} of (selected == null ? hunks.reverse() : [hunks[selected]])) {
    if (!after.every((line,i) => line === rows[at+i])) return null;
    rows.splice(at, after.length, ...before);
  }
  const restored = bom + rows.join(eol) + ending;
  return restored !== content ? restored : null;
}

function canUndoWork(file, data) {
  return data.patch && !data.partial && !/^@@ -(?:0,0 |\d+(?:,\d+)? \+0,0 )/m.test(data.patch) &&
    !/(^|[\\/])(\.git|\.hub-trash|\.\.)($|[\\/])/i.test(file);
}

async function prepareWorkChange(cwd, file, data, selected) {
  if (!canUndoWork(file,data)) throw Error('기록이 일부만 남았거나 파일을 추가·삭제한 경우 비교만 가능합니다.');
  const source = await readWorkFile(cwd, file);
  const content = reverseWorkPatch(source.content, data.patch, selected);
  if (content == null || !source.hash) throw Error('현재 파일과 변경 기록이 일치하지 않아 되돌릴 수 없습니다.');
  return {abs:source.abs, previous:source.content,
    body:{cwd:source.root, path:source.path, content, expectedHash:source.hash}};
}

async function saveWorkChange({abs, previous, body}) {
  const saved = await api('/api/code/file', {method:'POST',body,requireOk:true});
  if (!saved.ok || !saved.hash) throw Error(saved.error || '저장 결과를 확인할 수 없습니다.');
  return {abs, previous:body.content, body:{...body, content:previous, expectedHash:saved.hash}};
}

function workButton(parent, label, run) {
  const button=document.createElement('button');
  button.type='button';
  button.className='ghost btn-sm';
  button.textContent=label;
  button.onclick=run;
  parent.append(button);
  return button;
}

function mountWorkUndo(dialog, cwd, file, data) {
  const foot=document.createElement('div');
  foot.className='chat-work-undo';
  foot.innerHTML='<span role="status"></span>';
  $('.box',dialog).append(foot);
  const status=foot.firstChild;
  if (!canUndoWork(file,data)) {
    status.textContent='기록이 일부만 남았거나 파일을 추가·삭제한 경우 비교만 가능합니다.';
    return;
  }
  let change, redo, busy=false;
  const cancel=workButton(foot,'취소',reset);
  const undo=workButton(foot,'',e=>begin(e,null));
  undo.classList.add('danger');
  const chunks=dialog.querySelectorAll('[data-work-hunk]');
  const picks=[];
  if (chunks.length>1 && !/\n{2,}/.test(data.patch.trimEnd())) {
    chunks.forEach((node,i)=>picks.push(workButton(node,'구간 되돌리기',e=>begin(e,i))));
  }
  function reset() {
    change=null;
    cancel.hidden=true;
    for(const b of picks)b.disabled=!!redo;
    status.textContent=redo?'되돌렸습니다. 백업은 코드 → 버전에서 확인하세요.':'';
    undo.textContent=redo?'다시 적용':'이 파일 변경 되돌리기';
  }
  reset();
  async function begin(event, index) {
    if (busy || event.detail>1) return;
    busy=undo.disabled=cancel.hidden=true;
    for(const b of picks)b.disabled=true;
    try {
      if (change) {
        status.textContent=redo?'적용 중…':'되돌리는 중…';
        const inverse=await saveWorkChange(change);
        const compare=$('.work-compare',dialog);
        if(compare)compare.hidden=true;
        const applied=!!redo;
        redo=applied?null:inverse;
        reset();
        if(applied)status.textContent='다시 적용했습니다.';
        if(!dialog.open)toast(status.textContent);
        return;
      }
      status.textContent='현재 파일 확인 중…';
      change=redo || await prepareWorkChange(cwd,file,data,index);
      if (!dialog.open) return;
      const prompt=redo?'이 파일에 변경을 다시 적용할까요?':index==null?'이 답변에서 변경한 부분만 되돌릴까요?':
        chunks[index].dataset.workHunk+' · '+'이 구간만 되돌릴까요?';
      status.textContent=change.abs+'\n'+prompt;
      undo.textContent=redo?'다시 적용 확인':'되돌리기 확인';
      cancel.hidden=false;
      cancel.focus();
    } catch(e) {
      reset();
      status.textContent=e.status===409?'확인 중 파일이 변경되어 저장하지 않았습니다. 다시 확인하세요.':e.message;
      if(!dialog.open)toast(status.textContent,5000,'danger');
    } finally {busy=undo.disabled=false;}
  }
}

async function readWorkFile(cwd, file) {
  const read = root => api('/api/code/file?' + new URLSearchParams({cwd:root,path:file}), {requireOk:true});
  try { return await read(cwd); }
  catch (error) {
    // GemLatch records paths relative to the repository, even from a nested session.
    if (/^(?:[a-z]:|[\\/])/i.test(file) || !/파일을 찾을 수 없습니다|file not found/i.test(error.message)) throw error;
    const git = await api('/api/git/review?' + new URLSearchParams({cwd,summary:1}));
    if (!git.ok || !git.root || git.root === cwd) throw error;
    return read(git.root);
  }
}

const workReviewed = (()=>{
  try {return new Set(JSON.parse(sessionStorage.getItem('workReviewed')||'[]'));}
  catch{return new Set();}
})();
function bindWorkReview(button,sid,result,file) {
  const key=JSON.stringify([sid,result,file]);
  button.dataset.reviewKey=key;
  button.classList.toggle('work-reviewed',workReviewed.has(key));
}
function workReviewTools(dialog,{sid,result,file,cwd,ctx,data,target}) {
  const panel=$('.chat-work-diff',dialog);
  const bar=document.createElement('div');
  bar.className='work-review-tools';
  panel.after(bar);
  const key=JSON.stringify([sid,result,file]);
  const review=workButton(bar,'검토 완료',()=>{
    if(workReviewed.has(key))workReviewed.delete(key);
    else workReviewed.add(key);
    if(workReviewed.size>300)workReviewed.delete(workReviewed.values().next().value);
    try{sessionStorage.setItem('workReviewed',JSON.stringify([...workReviewed]));}catch{}
    document.querySelectorAll('[data-review-key]').forEach(b=>{
      if(b.dataset.reviewKey===key)b.classList.toggle('work-reviewed',workReviewed.has(key));
    });
    paint();
  });
  const paint=()=>{
    review.textContent=workReviewed.has(key)?'✓ 검토 완료':'검토 완료';
    review.setAttribute('aria-pressed',String(workReviewed.has(key)));
  };
  paint();
  if(target) for(const node of panel.querySelectorAll('[data-work-hunk]')){
    workButton(node,'수정 요청',()=>{
      const location=node.dataset.workHunk;
      const draft='다음 파일의 지정 구간만 수정하고 나머지는 유지하세요.'+'\n'+quotePath(file)+' '+location+'\n';
      if(stageReviewInChat(draft,[],target))dialog.close();
    });
  }
  const history=document.createElement('details');
  history.innerHTML='<summary>파일 이력</summary>';
  bar.append(history);
  let n=0;
  for(const m of ctx.messages||[]) {
    const r=m.workResult;
    const f=r?.files?.find(f=>f.path===file);
    if(!f)continue;
    n++;
    const time=Date.parse(m.ts);
    const label=(time?new Date(time).toLocaleString():'#'+n)+' · +'+(f.added??'?')+' / −'+(f.removed??'?');
    const b=workButton(history,(r.id===result?'현재 기록 · ':'')+label,()=>{
      dialog.close();
      openChatWorkDiff(sid,r.id,file,cwd,ctx);
    });
    b.disabled=r.id===result||!f.hasDiff;
  }
  if(!n)history.append('불러온 대화에 다른 변경 기록이 없습니다.');
  if(!cwd)return;
  const note=document.createElement('div');
  note.className='work-peers';
  panel.before(note);
  const norm=p=>p.replaceAll('\\','/').replace(/^\.\//,'');
  const rel=norm(file).startsWith(norm(cwd)+'/')?norm(file).slice(norm(cwd).length+1):norm(file);
  api('/api/session/edit-overlaps?'+new URLSearchParams({cwd,context:'1'})).then(info=>{
    if(!dialog.open)return;
    const agents=(info.sessions||[]).filter(s=>s.files.some(p=>norm(p)===rel)).map(s=>s.label);
    const match=info.overlaps?.find(f=>norm(f.path)===rel);
    if(match||agents.length)note.textContent=(match?'⚠ 동시 편집 주의':'최근 15분 편집 기록')+' · '+(match?.agents||agents).join(', ');
  }).catch(()=>{});
  const compare=workButton(bar,'현재와 비교',async()=>{
    if(!output.hidden){output.hidden=true;return;}
    compare.disabled=true;
    try {
      const source=await readWorkFile(cwd,file);
      const lines=source.content.replace(/^\ufeff/,'').split(/\r?\n/);
      const last=data.patch.replace(/\n+$/,'').split(/\n{2,}/).at(-1);
      let body='';
      for(const block of last.split(/^@@ /m).slice(1)){
        const [head,...patch]=block.split('\n');
        const match=/\+(\d+)(?:,(\d+))? @@/.exec(head);
        if(!match)continue;
        const start=Number(match[1])-1;
        const after=patch.filter(line=>/^[ +]/.test(line)).map(line=>line.slice(1));
        if(start<0 || !after.length || after.length!==Number(match[2]??1))continue;
        body+='@@ '+head+'\n'+HUB_EDITOR_TOOLS.diff(after.join('\n'),lines.slice(start,start+after.length).join('\n'))+'\n';
      }
      output.textContent=body?'마지막 변경 구간과 현재 같은 줄 비교'+'\n'+body:'비교할 수 있는 구간이 없습니다.';
    } catch(e){output.textContent=e.message;}
    finally{compare.disabled=false;output.hidden=false;output.scrollIntoView({block:'nearest'});}
  });
  const output=document.createElement('pre');
  output.hidden=true;
  output.className='work-compare';
  bar.after(output);
}

function openWorkBatch(sid,result,cwd,files) {
  const {dialog,panel}=workDialog('선택 파일 되돌리기');
  panel.className='work-batch';
  panel.replaceChildren();
  const rows=files.filter(f=>f.hasDiff).map(f=>{
    const label=document.createElement('label');
    const input=document.createElement('input');
    input.type='checkbox';
    label.append(input,document.createTextNode(f.path));
    panel.append(label);
    return {input,file:f.path,label};
  });
  const msg=document.createElement('div');
  msg.setAttribute('role','status');
  panel.after(msg);
  let pending=[];
  const reset=()=>{
    pending=[];
    rows.forEach(r=>{r.input.disabled=false;r.label.lastChild.textContent=r.file;});
    cancel.hidden=true;
    go.textContent='선택 파일 확인';
  };
  const cancel=workButton($('.box',dialog),'취소',()=>{reset();msg.textContent='';});
  const go=workButton($('.box',dialog),'',async event=>{
    if(go.disabled||event.detail>1)return;
    const selected=rows.filter(r=>r.input.checked);
    if(!selected.length){msg.textContent='파일을 선택하세요.';return;}
    go.disabled=cancel.hidden=true;
    rows.forEach(r=>r.input.disabled=true);
    let file='',done=0;
    try {
      if(!pending.length) {
        msg.textContent='현재 파일 확인 중…';
        for(const r of selected) {
          file=r.file;
          const data=await api('/api/transcript/work-diff?'+new URLSearchParams({id:sid,result,file}),{requireOk:true});
          if(!dialog.open)return;
          const change=await prepareWorkChange(cwd,file,data);
          if(!dialog.open)return;
          if(pending.some(c=>c.abs===change.abs))throw Error('같은 파일이 중복되었습니다.');
          pending.push(change);
          r.label.lastChild.textContent=change.abs;
        }
        msg.textContent='선택한 파일을 순서대로 저장합니다. 충돌하면 그 자리에서 중단합니다.';
        go.textContent='되돌리기 확인';
        cancel.hidden=false;
        cancel.focus();
        return;
      }
      for(const change of pending) {
        if(!dialog.open)break;
        file=change.abs;
        msg.textContent=(done+1)+' / '+pending.length+' · '+file;
        await saveWorkChange(change);
        selected[done++].input.checked=false;
      }
      msg.textContent=done+' / '+pending.length+' · '+'되돌렸습니다. 백업은 코드 → 버전에서 확인하세요.';
      if(dialog.open)go.hidden=true;
    } catch(e){
      msg.textContent=done+' / '+selected.length+' · '+file+' · '+e.message;
      reset();
    } finally{
      if(!dialog.open && (pending.length||done))toast(msg.textContent);
      go.disabled=false;
    }
  });
  reset();
}

function workDialog(file) {
  const dialog = document.createElement('dialog');
  dialog.className = 'dlg artifact-preview chat-work-dialog';
  dialog.innerHTML = `<div class="box wide">
    <div class="artifact-preview-head"><b title="${esc(file)}">${esc(file)}</b>
      <button type="button" class="ghost icon-btn btn-sm" aria-label="닫기">${ICO.close}</button></div>
    <div class="pg-diff-pre chat-work-diff" role="region" aria-label="기록된 변경 내용" tabindex="0">불러오는 중…</div>
  </div>`;
  const panel = $('.chat-work-diff', dialog);
  $('button', dialog).onclick = () => dialog.close();
  let outside = false;
  dialog.onpointerdown = e => { outside = e.target === dialog && e.button === 0; };
  dialog.onpointerup = e => { outside &&= e.target === dialog; };
  dialog.onpointercancel = () => { outside = false; };
  dialog.onclick = e => {
    if (outside && e.target === dialog) {
      e.stopPropagation();
      dialog.close();
    }
    outside = false;
  };
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
  return {dialog,panel};
}

async function openChatWorkDiff(sid,result,file,cwd,ctx={}) {
  const target=artifactChatTarget();
  const {dialog,panel}=workDialog(file);
  try {
    const params = new URLSearchParams({ id: sid, result, file });
    const data = await api(`/api/transcript/work-diff?${params}`);
    if (!dialog.open) return;
    panel.textContent = data.patch ? '' : '기록된 변경 내용을 찾을 수 없습니다.';
    let lineNumber = 0;
    const lines = data.patch?.split('\n') || [];
    $('.artifact-preview-head b', dialog).insertAdjacentHTML('afterend', diffCounts(lines));
    for (const line of lines) {
      const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
      if (hunk) lineNumber = Number(hunk[1]);
      const lineNode = document.createElement('div');
      lineNode.className = gitDiffLineClass(line);
      lineNode.textContent = line || ' ';
      if (hunk) lineNode.dataset.workHunk = hunk[0];
      if (line.startsWith('+') && !line.startsWith('+++') && lineNumber && target) {
        const at = lineNumber;
        const ask = document.createElement('button');
        ask.type = 'button';
        ask.className = 'ghost btn-sm';
        ask.textContent = String(at);
        ask.setAttribute('aria-label', '이 줄에 대해 질문');
        ask.onclick = () => {
          dialog.close();
          stageReviewInChat(`파일: ${quotePath(file)}\n줄: ${at}\n`, [], target);
        };
        lineNode.prepend(ask);
      }
      if (/^[+ ]/.test(line) && !line.startsWith('+++') && lineNumber) lineNumber++;
      panel.append(lineNode);
    }
    if (data.patch) {
      workReviewTools(dialog,{sid,result,file,cwd,ctx,data,target});
      if (cwd) mountWorkUndo(dialog,cwd,file,data);
    }
    if (data.partial) panel.append('\n일부 변경만 표시합니다.');
  } catch {
    panel.textContent = '기록된 변경 내용을 찾을 수 없습니다.';
  }
}
