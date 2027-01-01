'use strict';

(function initHubIntegrityUI() {
  const MAX_IMAGES = 3;
  const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
  const ALLOWED_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
  const hEsc = (v) => (typeof window.esc === 'function'
    ? window.esc(v)
    : String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));

  let integrityDrawer = null;
  let bugReportDrawer = null;

  function ensureStyles() {
    if (document.getElementById('hub-integrity-styles')) return;
    const style = document.createElement('style');
    style.id = 'hub-integrity-styles';
    style.textContent = `
      .hi-stack { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
      .hi-card { border: 1px solid var(--line); border-radius: 10px; background: var(--panel2); padding: 12px; display: flex; flex-direction: column; gap: 8px; min-width: 0; }
      .hi-banner { display: flex; align-items: flex-start; gap: 8px; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--line-strong); font-size: 12.5px; line-height: 1.45; }
      .hi-banner.warn { background: color-mix(in srgb, var(--warn) 12%, var(--panel)); border-color: color-mix(in srgb, var(--warn) 42%, var(--line)); color: var(--text); }
      .hi-banner.danger { background: color-mix(in srgb, var(--danger) 10%, var(--panel)); border-color: color-mix(in srgb, var(--danger) 42%, var(--line)); color: var(--text); }
      .hi-banner.ok { background: color-mix(in srgb, var(--ok) 10%, var(--panel)); border-color: color-mix(in srgb, var(--ok) 36%, var(--line)); color: var(--text); }
      .hi-metrics { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
      .hi-metric { border: 1px solid var(--line); border-radius: 8px; background: var(--panel); padding: 8px 10px; display: flex; flex-direction: column; gap: 2px; }
      .hi-metric span { font-size: 11.5px; color: var(--muted); }
      .hi-metric strong { font-size: 17px; font-variant-numeric: tabular-nums; line-height: 1.2; }
      .hi-file-list { margin: 6px 0 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 4px; max-height: 240px; overflow: auto; }
      .hi-file-list li { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 12px; padding: 5px 8px; border-radius: 6px; background: var(--panel); border: 1px solid var(--line); min-width: 0; }
      .hi-file-list code { min-width: 0; overflow-wrap: anywhere; font-size: 11.5px; }
      .hi-field { display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; }
      .hi-field label { font-weight: 600; color: var(--text); }
      .hi-field textarea, .hi-field input[type="password"], .hi-field input[type="url"], .hi-field input[type="text"] { width: 100%; box-sizing: border-box; }
      .hi-field :focus-visible, .hi-stack button:focus-visible, .hi-stack summary:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
      #hubBugForm .badge { white-space:normal; overflow-wrap:anywhere; }
      #hubBugForm input[type=file] { max-width:100%; min-width:0; }
      .hi-img-list { display: flex; flex-direction: column; gap: 6px; margin: 0; padding: 0; list-style: none; }
      .hi-img-item { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 8px; border-radius: 8px; background: var(--panel); border: 1px solid var(--line); font-size: 12px; min-width: 0; }
      .hi-img-item span { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .hi-img-thumb { width: 32px; height: 32px; object-fit: cover; border-radius: 5px; border: 1px solid var(--line); flex: none; }
      .hi-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
      .hi-num { font-variant-numeric: tabular-nums; }
      .hi-check { display: flex; align-items: flex-start; gap: 8px; font-size: 12.5px; cursor: pointer; line-height: 1.4; }
      .hi-check input { margin-top: 2px; flex: none; }
      @media (prefers-reduced-motion: reduce) { .hi-card, .hi-banner { transition: none; animation: none; } }
    `;
    document.head.appendChild(style);
  }

  async function reqJson(url, opts = {}) {
    if (typeof window.api === 'function') {
      return window.api(url, { requireOk: true, ...opts });
    }
    const res = await fetch(url, {
      method: opts.method || 'GET',
      headers: opts.body ? { 'Content-Type': 'application/json' } : undefined,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || `HTTP ${res.status}`), { data, status: res.status });
    return data;
  }

  function formatBytes(bytes) {
    const n = Number(bytes);
    if (!Number.isFinite(n) || n < 0) return '알 수 없음';
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / (1024 * 1024)).toFixed(2)} MB`;
  }

  function normalizeIntegrity(data) {
    const modeRaw = String(data?.mode || (data?.installed ? 'installed' : 'dev')).toLowerCase();
    const isInstalled = modeRaw === 'installed' || modeRaw === 'install' || modeRaw === 'release';
    const rawFiles = Array.isArray(data?.files) ? data.files : [];
    const listOf = (val, status) => (Array.isArray(val) ? val.map((item) => (
      typeof item === 'string' ? { path: item, status } : { path: item?.path || item?.file || String(item || ''), status }
    )) : []);
    const files = rawFiles.length
      ? rawFiles.map((f) => ({ path: f?.path || f?.file || String(f || ''), status: String(f?.status || 'ok').toLowerCase() }))
      : [
        ...listOf(data?.missing, 'missing'),
        ...listOf(data?.modified, 'modified'),
        ...listOf(data?.okFiles, 'ok'),
      ];
    const counts = data?.counts || data?.summary || {};
    const okCount = Number.isFinite(Number(counts.ok ?? data?.okCount))
      ? Number(counts.ok ?? data?.okCount)
      : (typeof data?.ok === 'number' ? data.ok : files.filter((f) => f.status === 'ok').length);
    const missingCount = Number.isFinite(Number(counts.missing ?? data?.missingCount))
      ? Number(counts.missing ?? data?.missingCount)
      : (Array.isArray(data?.missing) ? data.missing.length : files.filter((f) => f.status === 'missing').length);
    const modifiedCount = Number.isFinite(Number(counts.modified ?? data?.modifiedCount))
      ? Number(counts.modified ?? data?.modifiedCount)
      : (Array.isArray(data?.modified) ? data.modified.length : files.filter((f) => f.status === 'modified').length);
    return {
      isInstalled,
      modeLabel: isInstalled ? '설치 모드' : '개발 모드',
      restartPending: Boolean(data?.restartPending),
      okCount,
      missingCount,
      modifiedCount,
      files,
      checkedAt: data?.checkedAt || data?.audit?.checkedAt || '',
      incomplete: data?.ok !== true || okCount < 1 || Number(data?.checked ?? okCount) !== okCount,
      version: data?.version || '',
      detail: data?.message || data?.note || '',
    };
  }

  function statusMeta(st) {
    if (st === 'missing') return { cls: 'badge lim', icon: '✕', text: '누락' };
    if (st === 'modified') return { cls: 'badge warn', icon: '△', text: '변경됨' };
    return { cls: 'badge ok', icon: '✓', text: '정상' };
  }

  function renderFileList(files) {
    if (!files.length) return '';
    const problematic = files.filter((f) => f.status !== 'ok');
    const ordered = [...problematic, ...files.filter((f) => f.status === 'ok')];
    const itemsHtml = ordered.map((f) => {
      const m = statusMeta(f.status);
      return `<li><code>${hEsc(f.path)}</code><span class="${m.cls}" style="flex:none">${m.icon} ${m.text}</span></li>`;
    }).join('');
    if (ordered.length > 8) {
      return `<details class="hi-card"${problematic.length ? ' open' : ''}>
        <summary style="cursor:pointer;font-size:12.5px;font-weight:600">검사 파일 목록 (${ordered.length}개${problematic.length ? ` · 이상 ${problematic.length}개` : ''})</summary>
        <ul class="hi-file-list">${itemsHtml}</ul>
      </details>`;
    }
    return `<div class="hi-card">
      <strong style="font-size:12.5px">검사 파일 목록 (${ordered.length}개)</strong>
      <ul class="hi-file-list">${itemsHtml}</ul>
    </div>`;
  }

  function openIntegrityCheck() {
    ensureStyles();
    if (integrityDrawer?.isConnected) {
      integrityDrawer.close?.();
      integrityDrawer = null;
    }
    const d = openDrawer({
      title: '허브 파일 무결성 검사',
      width: 520,
      focus: true,
      bodyHTML: `<div class="hi-stack" data-hi-root>
        <div role="status" aria-live="polite" class="hi-card">
          <span>⏳ 무결성 검사를 실행하는 중입니다…</span>
        </div>
      </div>`,
      footerHTML: `<button type="button" class="btn-sm" data-hi-recheck>다시 검사</button>
        <button type="button" class="btn-sm" data-hi-update>업데이트 확인</button>
        <button type="button" class="primary btn-sm" data-hi-bug>오류 리포트 열기</button>`,
      onClose: () => { if (integrityDrawer === d) integrityDrawer = null; },
    });
    integrityDrawer = d;
    const root = d.querySelector('[data-hi-root]');
    const recheckBtn = d.querySelector('[data-hi-recheck]');
    const updateBtn = d.querySelector('[data-hi-update]');
    const bugBtn = d.querySelector('[data-hi-bug]');

    async function runCheck() {
      if (!root?.isConnected) return;
      recheckBtn.disabled = true;
      recheckBtn.textContent = '검사 중…';
      root.innerHTML = '<div role="status" aria-live="polite" class="hi-card"><span>⏳ 파일 해시와 실행 바이너리를 비교하는 중…</span></div>';
      try {
        const data = await reqJson('/api/system/verify-integrity');
        if (!d.isConnected) return;
        const info = normalizeIntegrity(data);
        const hasIssues = info.incomplete || info.missingCount > 0 || info.modifiedCount > 0;
        const overallBadge = hasIssues
          ? '<span class="badge warn">⚠ 점검 필요</span>'
          : info.isInstalled ? '<span class="badge ok">✓ 무결성 정상</span>' : '<span class="badge ok">✓ 개발 파일 확인됨</span>';
        const modeBadge = `<span class="badge ${info.isInstalled ? 'c' : 'dormant'}">${info.isInstalled ? '📦' : '🛠'} ${hEsc(info.modeLabel)}</span>`;
        root.innerHTML = `
          <div class="hi-card">
            <div class="row" style="justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
              <div class="row" style="gap:6px;flex-wrap:wrap;align-items:center">
                ${modeBadge}
                ${overallBadge}
              </div>
              ${info.version ? `<span class="ums hi-num">${hEsc(info.version)}</span>` : ''}
            </div>
            ${info.checkedAt ? `<div class="ums" style="margin:0">검사 시각: ${hEsc(new Date(info.checkedAt).toLocaleString())}</div>` : ''}
            ${info.detail ? `<p class="ums" style="margin:0">${hEsc(info.detail)}</p>` : ''}
          </div>
          ${hasIssues ? `<div class="hi-banner warn" role="alert">${info.isInstalled
            ? '업데이트 확인에서 새 버전을 설치하거나, 복구할 버전이 있으면 이전 버전으로 되돌리세요.'
            : '개발 모드에서는 실행 파일과 화면 파일의 존재를 확인합니다. 누락된 파일을 빌드한 뒤 다시 검사하세요.'}</div>`
            : !info.isInstalled ? '<div class="ums">개발 모드에서는 파일 존재 여부만 확인합니다.</div>' : ''}
          ${info.restartPending ? `
            <div class="hi-banner warn" role="alert">
              <span aria-hidden="true">⚠</span>
              <div>
                <strong>재시작 필요 — 디스크와 실행 바이너리가 다릅니다</strong>
                <div class="ums" style="margin-top:2px">업데이트 또는 빌드가 완료되었습니다. 허브를 재시작하면 새 바이너리가 적용됩니다.</div>
              </div>
            </div>` : ''}
          <div class="hi-metrics" aria-label="검사 요약">
            <div class="hi-metric"><span>✓ 정상</span><strong style="color:var(--ok)">${info.okCount}</strong></div>
            <div class="hi-metric"><span>✕ 누락</span><strong style="color:${info.missingCount ? 'var(--danger)' : 'var(--muted)'}">${info.missingCount}</strong></div>
            <div class="hi-metric"><span>△ 변경됨</span><strong style="color:${info.modifiedCount ? 'var(--warn)' : 'var(--muted)'}">${info.modifiedCount}</strong></div>
          </div>
          ${renderFileList(info.files)}
        `;
      } catch (err) {
        if (!d.isConnected) return;
        root.innerHTML = `<div class="hi-banner danger" role="alert">
          <span aria-hidden="true">✕</span>
          <div>
            <strong>무결성 검사를 완료하지 못했습니다</strong>
            <div class="ums" style="margin-top:2px">${hEsc(err?.message || '서버 응답을 확인하세요.')}</div>
          </div>
        </div>`;
      } finally {
        if (recheckBtn.isConnected) {
          recheckBtn.disabled = false;
          recheckBtn.textContent = '다시 검사';
        }
      }
    }

    recheckBtn.onclick = () => { void runCheck(); };
    updateBtn.onclick = async () => {
      if (typeof window.select === 'function') {
        d.close();
        window.select({ kind: 'appearance', focusSection: 'hub-update' });
        return;
      }
      updateBtn.disabled = true;
      try {
        const u = await reqJson('/api/system/update');
        window.toast?.(u?.available ? `새 버전 ${u.available.tag}이 있습니다.` : '현재 최신 버전입니다.');
      } catch (err) {
        window.toast?.(err?.message || '업데이트 상태를 확인하지 못했습니다.', 4500, 'danger');
      } finally {
        if (updateBtn.isConnected) updateBtn.disabled = false;
      }
    };
    bugBtn.onclick = () => {
      d.close();
      openBugReport();
    };

    void runCheck();
    return d;
  }

  function fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error(`파일을 읽지 못했습니다: ${file.name}`));
      reader.onload = () => {
        const res = String(reader.result || '');
        const idx = res.indexOf(',');
        resolve({ dataUrl: res, base64: idx >= 0 ? res.slice(idx + 1) : res });
      };
      reader.readAsDataURL(file);
    });
  }

  function openBugReport() {
    ensureStyles();
    if (bugReportDrawer?.isConnected) {
      bugReportDrawer.close?.();
      bugReportDrawer = null;
    }
    const d = openDrawer({
      title: '오류 리포트 작성 · 진단 전송',
      width: 540,
      focus: true,
      bodyHTML: `<form id="hubBugForm" class="hi-stack" novalidate>
        <p class="ums" style="margin:0">로그와 진단 스냅샷을 압축하며, 민감정보(토큰·키·비밀번호)는 전송 전에 마스킹됩니다.</p>
        <div class="hi-field">
          <label for="hubBugNote">상황 설명 (필수)</label>
          <span id="hubBugNoteHint" class="ums" style="margin:0">발생한 동작, 오류 메시지, 재현 순서를 적어 주세요.</span>
          <textarea id="hubBugNote" name="note" rows="5" maxlength="4000" required aria-describedby="hubBugNoteHint" placeholder="예: 업데이트 확인 버튼 클릭 후 재시작 안내가 사라지지 않습니다."></textarea>
        </div>
        <div class="hi-field">
          <label for="hubBugImages">스크린샷 첨부 (선택 · 최대 ${MAX_IMAGES}장)</label>
          <span id="hubBugImgHint" class="ums" style="margin:0">PNG, JPEG, 정지 WebP · 한 장당 5 MiB, 4096×4096 이하 · ZIP 최대 4 MiB. 사진 속 글자는 가려지지 않습니다.</span>
          <input id="hubBugImages" name="images" type="file" accept="image/png,image/jpeg,image/webp" multiple aria-describedby="hubBugImgHint">
          <ul class="hi-img-list" data-hi-img-list hidden></ul>
        </div>
        <div class="hi-card">
          <label class="hi-check" for="hubBugStageChbook">
            <input id="hubBugStageChbook" name="stageChbook" type="checkbox">
            <span><strong>이 PC에 CHBook 초안 저장</strong><br><span class="ums">민감정보를 가린 설명을 로컬에 저장합니다. 기존 초안을 대체합니다.</span></span>
          </label>
          <label class="hi-check" for="hubBugPublishChbook" hidden>
            <input id="hubBugPublishChbook" type="checkbox">
            <span><strong>CHBook에 이슈 등록</strong><br><span class="ums">게시판에 설명만 공유합니다. 로그와 이미지는 제외합니다.</span></span>
          </label>
          <label class="hi-check" for="hubBugSendDiscord">
            <input id="hubBugSendDiscord" name="sendDiscord" type="checkbox">
            <span><strong>Discord 웹훅으로 전송</strong><br><span class="ums">설명, 진단 로그, 선택한 이미지를 ZIP으로 보냅니다. CHBook 등록도 선택하면 등록 성공 후 보냅니다.</span></span>
          </label>
          <div class="hi-field" data-hi-discord-wrap hidden>
            <label for="hubBugWebhook">Discord 웹훅 URL (선택)</label>
            <span id="hubBugWebhookHint" class="ums" style="margin:0">비워 두면 허브에 저장된 Discord 웹훅을 사용합니다.</span>
            <input id="hubBugWebhook" name="discordWebhookUrl" type="password" autocomplete="off" inputmode="url" autocorrect="off" autocapitalize="none" spellcheck="false" aria-describedby="hubBugWebhookHint" placeholder="https://discord.com/api/webhooks/...">
          </div>
        </div>
        <div data-hi-err class="hi-banner danger" role="alert" hidden></div>
        <div data-hi-result class="hi-card" role="status" aria-live="polite" hidden></div>
      </form>`,
      footerHTML: `<button type="button" class="ghost btn-sm" data-drw-close>닫기</button>
        <button type="submit" form="hubBugForm" class="primary btn-sm" data-hi-submit>진단 리포트 생성</button>`,
      onClose: () => { if (bugReportDrawer === d) bugReportDrawer = null; },
    });
    bugReportDrawer = d;

    const form = d.querySelector('#hubBugForm');
    const noteEl = d.querySelector('#hubBugNote');
    const imgInput = d.querySelector('#hubBugImages');
    const imgList = d.querySelector('[data-hi-img-list]');
    const chbookBox = d.querySelector('#hubBugStageChbook');
    const publishBox = d.querySelector('#hubBugPublishChbook');
    const discordBox = d.querySelector('#hubBugSendDiscord');
    const discordWrap = d.querySelector('[data-hi-discord-wrap]');
    const webhookEl = d.querySelector('#hubBugWebhook');
    const errEl = d.querySelector('[data-hi-err]');
    const resultEl = d.querySelector('[data-hi-result]');
    const submitBtn = d.querySelector('[data-hi-submit]');

    const attached = [];
    const deliveryOptions=()=>{
      publishBox.parentElement.hidden=!chbookBox.checked || !window.HUB_ADDONS?.isChbookConfigured?.();
      if (publishBox.parentElement.hidden) publishBox.checked=false;
      discordWrap.hidden=!discordBox.checked;
      if (!discordBox.checked) webhookEl.value='';
      submitBtn.textContent=publishBox.checked || discordBox.checked ? '전송 대상 확인' : '진단 리포트 생성';
    };
    for (const box of [chbookBox,publishBox,discordBox]) box.addEventListener('change', deliveryOptions);
    window.addEventListener('hub:addons-updated',deliveryOptions);
    d.addEventListener('close',()=>window.removeEventListener('hub:addons-updated',deliveryOptions),{once:true});

    function showError(msg) {
      if (!msg) {
        errEl.hidden = true;
        errEl.textContent = '';
        return;
      }
      errEl.hidden = false;
      errEl.innerHTML = `<span aria-hidden="true">✕</span><span>${hEsc(msg)}</span>`;
    }

    function renderImages() {
      imgList.hidden = !attached.length;
      imgList.innerHTML = attached.map((img, i) => `<li class="hi-img-item">
        <div class="row" style="gap:8px;align-items:center;min-width:0">
          <img class="hi-img-thumb" src="${hEsc(img.dataUrl)}" alt="${hEsc(img.name)} 미리보기">
          <span title="${hEsc(img.name)}">${hEsc(img.name)}</span>
          <span class="badge hi-num" style="flex:none">${hEsc(formatBytes(img.size))}</span>
        </div>
        <button type="button" class="ghost btn-sm" data-hi-rm-img="${i}" aria-label="${hEsc(img.name)} 제거">제거</button>
      </li>`).join('');
      imgList.querySelectorAll('[data-hi-rm-img]').forEach((btn) => {
        btn.onclick = () => {
          attached.splice(Number(btn.dataset.hiRmImg),1);
          renderImages();
          showError('');
        };
      });
    }

    noteEl.addEventListener('input', () => {
      noteEl.setAttribute('aria-invalid', 'false');
      if (errEl.textContent.includes('설명')) showError('');
    });

    imgInput.addEventListener('change', async () => {
      showError('');
      const picked = [...(imgInput.files || [])];
      imgInput.value = '';
      if (!picked.length) return;
      if (attached.length + picked.length > MAX_IMAGES) {
        showError(`이미지는 최대 ${MAX_IMAGES}장까지 첨부할 수 있습니다.`);
        return;
      }
      for (const f of picked) {
        const ext=f.name.split('.').pop().toLowerCase().replace(/^jpg$/,'jpeg');
        if (!ALLOWED_MIMES.has(f.type) || 'image/'+ext!==f.type) {
          showError(`지원하지 않는 이미지 형식입니다: ${f.name} (PNG, JPEG, WebP만 가능)`);
          return;
        }
        if (f.size <= 0 || f.size > MAX_IMAGE_BYTES) {
          showError(`이미지 크기가 5 MiB를 초과했거나 비어 있습니다: ${f.name} (${formatBytes(f.size)})`);
          return;
        }
      }
      submitBtn.disabled=imgInput.disabled=true;
      try {
        const next=[];
        for (const f of picked) {
          const encoded = await fileToBase64(f);
          const image = new Image();
          image.src=encoded.dataUrl;
          try { await image.decode(); } catch { throw Error('손상되었거나 위조된 이미지입니다.'); }
          if (Math.max(image.naturalWidth,image.naturalHeight)>4096) throw Error('이미지 해상도는 최대 4096×4096입니다.');
          next.push({
            name: f.name,
            type: f.type,
            size: f.size,
            data: encoded.base64,
            dataUrl: encoded.dataUrl,
          });
        }
        attached.push(...next);
        renderImages();
      } catch (err) {
        showError(err?.message || '이미지를 인코딩하지 못했습니다.');
      } finally {
        submitBtn.disabled=imgInput.disabled=false;
      }
    });

    function channelBadge(label, statusObj) {
      if (!statusObj) return `<span class="badge dormant">— ${hEsc(label)}: 미요청</span>`;
      if (!statusObj.error && (statusObj.posted || statusObj.sent || statusObj.staged)) {
        const extra = statusObj.posted ? '이슈 등록됨' : statusObj.staged ? '로컬 초안 저장됨' : '전송됨';
        return `<span class="badge ok">✓ ${hEsc(label)}: ${hEsc(extra)}</span>`;
      }
      if (statusObj.skipped) {
        return `<span class="badge warn">△ ${hEsc(label)}: 건너뜀 (${hEsc(statusObj.reason || statusObj.message || '미설정')})</span>`;
      }
      if (statusObj.error || statusObj.status) {
        return `<span class="badge lim">✕ ${hEsc(label)}: 실패 (${hEsc(statusObj.error || `HTTP ${statusObj.status}`)})</span>`;
      }
      return `<span class="badge dormant">— ${hEsc(label)}: 미전송</span>`;
    }

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (submitBtn.disabled) return;
      showError('');
      resultEl.hidden = true;
      const note = noteEl.value.trim();
      if (!note) {
        noteEl.setAttribute('aria-invalid', 'true');
        showError('상황 설명을 입력해 주세요.');
        noteEl.focus();
        return;
      }
      const webhookUrl = webhookEl.value.trim();
      if (discordBox.checked && webhookUrl) {
        try {
          const parsed = new URL(webhookUrl);
          if (parsed.origin !== 'https://discord.com' || parsed.username || parsed.password ||
              !/^\/api\/webhooks\/\d+\/[\w-]+$/.test(parsed.pathname) || parsed.hash) throw new Error();
        } catch {
          webhookEl.setAttribute('aria-invalid', 'true');
          showError('Discord에서 복사한 HTTPS 웹훅 주소를 확인하세요.');
          webhookEl.focus();
          return;
        }
      }
      webhookEl.setAttribute('aria-invalid', 'false');
      submitBtn.disabled = true;
      const publishChbook=chbookBox.checked && publishBox.checked;
      const sendDiscord=discordBox.checked;
      const external=publishChbook || sendDiscord;
      const controls=[...form.querySelectorAll('input,textarea,button')];
      let attempted=false;
      try {
        if (external) {
          const detail=[
            publishChbook && 'CHBook 게시판에 마스킹한 설명과 작성자 이름을 공개합니다.',
            sendDiscord && `Discord로 설명, 진단 로그, 이미지 ${attached.length}장을 보냅니다. 이미지 속 정보는 직접 확인하세요.`,
          ].filter(Boolean).join(' ');
          if (!await confirmHubAction({title:'진단 내용을 전송할까요?',detail,action:'확인 후 전송'}) || !d.isConnected) return;
          if (publishChbook && !publishBox.checked) return showError('CHBook 연결 상태를 확인하세요.');
        }
        submitBtn.textContent = external ? '리포트 전송 중…' : '리포트 생성 중…';
        controls.forEach(el=>{el.disabled=true;});
        const payload = {
          note,
          attachments: attached.map(({ name, type, data }) => ({ name, mime: type, dataBase64: data })),
          stageChbook: Boolean(chbookBox.checked),
          publishChbook,sendDiscord,mailDraft:true,
          ...(external ? {confirmed:true,requestId:crypto.randomUUID()} : {}),
          ...(discordBox.checked && webhookUrl ? { webhookUrl } : {}),
        };
        attempted=external;
        const res = await reqJson('/api/diagnostics/report', { method: 'POST', body: payload });
        if (!d.isConnected) return;
        const zipBytes = res?.zipBytes ?? res?.zipSize ?? res?.bytes;
        const scrubbed = Number(res?.scrubbedCount ?? res?.scrubbed ?? 0);
        const chbStatus = chbookBox.checked ? res?.chbook || {} : null;
        const dscStatus = sendDiscord ? res?.discord || {} : null;
        const failed=chbookBox.checked && !(publishChbook ? chbStatus.posted : chbStatus.staged) ||
          sendDiscord && !dscStatus.sent;
        const heading=failed?'전송 결과를 확인하세요':'진단 리포트가 생성되었습니다';
        resultEl.hidden = false;
        resultEl.innerHTML = `
          <div class="row" style="justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
            <strong>${heading}</strong>
            ${res?.reportId ? `<code class="ums">${hEsc(res.reportId)}</code>` : ''}
          </div>
          <div class="hi-metrics" style="grid-template-columns:repeat(2,minmax(0,1fr))">
            <div class="hi-metric"><span>ZIP 크기</span><strong>${hEsc(formatBytes(zipBytes))}</strong></div>
            <div class="hi-metric"><span>민감정보 마스킹</span><strong>${scrubbed}건</strong></div>
          </div>
          <div class="row" style="gap:6px;flex-wrap:wrap">
            ${channelBadge('CHBook', chbStatus)}
            ${channelBadge('Discord', dscStatus)}
          </div>
          ${res?.path ? `<div class="ums" style="margin:0">저장 경로: <code>${hEsc(res.path)}</code></div>` : ''}
          ${res?.warning ? `<div class="ums" style="margin:0;color:var(--warn)">⚠ ${hEsc(res.warning)}</div>` : ''}
        `;
        if (res?.mailDraft?.body) {
          const mail=document.createElement('a');
          mail.textContent='마스킹된 요약으로 메일 작성';
          mail.href='mailto:?subject='+encodeURIComponent(res.mailDraft.subject)+'&body='+encodeURIComponent(res.mailDraft.body);
          resultEl.append(mail);
        }
        resultEl.scrollIntoView({block:'nearest'});
        window.toast?.(heading);
      } catch (err) {
        if (!d.isConnected) return;
        showError(attempted?'전송을 확인하지 못했습니다. 다시 보내기 전에 등록 결과를 확인하세요.':
          err?.message || '진단 리포트 생성에 실패했습니다. 입력 내용을 확인하세요.');
      } finally {
        if (submitBtn.isConnected) {
          controls.forEach(el=>{el.disabled=false;});
          submitBtn.disabled = false;
          if (attempted) publishBox.checked=discordBox.checked=false;
          deliveryOptions();
        }
      }
    });

    return d;
  }

  function importPanel(group) {
    const details=document.createElement('details');
    details.innerHTML=`<summary>누락 파일 추가 가져오기</summary>
      <p class="ums">기존 파일은 그대로 둡니다. 신뢰하는 로컬 허브 폴더를 선택하고 추가할 파일 수를 확인하세요.</p>
      <div class="row" style="flex-wrap:wrap;gap:12px">
        <label>GPU 서버 <select aria-label="GPU 서버 가져오기"><option value="">제외</option>
          <option value="gpu">목록만</option><option value="gpu-private">목록 및 비밀번호·키 경로</option></select></label>
        <label><input type="checkbox" value="vault"> 공용 자원 · 스킬, MCP 서버 및 인증 설정, 지침·규칙</label>
        <label><input type="checkbox" value="calendar"> 일반 일정</label>
        <label><input type="checkbox" value="schedules"> 예약 (일시정지)</label>
        <label><input type="checkbox" value="teams"> Teams 비공개 일정 주소</label>
        <label><input type="checkbox" value="google"> Colab·Google 인증 파일과 사용량 설정</label>
      </div>
      <p class="ums">공용 자원은 이전 설치의 기본 vault에서 가져옵니다. 같은 이름의 스킬과 기존 설정 파일은 유지합니다. 사용자 지정 저장소는 공통 자원 → 경로 설정에서 연결하세요.</p>
      <p><button type="button" class="btn-sm" data-compare>원본 폴더 선택 및 비교</button></p>
      <div role="status" style="white-space:pre-line"></div>`;
    const button=details.querySelector('button'), out=details.querySelector('[role=status]');
    if (!desktopInvoke) {
      button.disabled=true;
      out.textContent='설치된 Hub 데스크톱 앱에서 사용할 수 있습니다.';
    }
    button.onclick=async()=>{
      const categories=Array.from(details.querySelectorAll('select,input:checked'),el=>el.value).filter(Boolean);
      if(!categories.length){out.textContent='가져올 항목을 선택하세요.';return;}
      button.disabled=true;
      out.textContent='원본 폴더 선택 대기 중…';
      try {
        out.textContent=await desktopInvoke('supplement_hub',{categories});
      } catch(e){
        out.textContent=/not allowed|not found/i.test(String(e))?'업데이트된 런처를 다시 열어 주세요.':String(e);
      } finally {button.disabled=false;}
    };
    group.querySelector('.settings-group-body').append(details);
  }
  function mountSystem(view) {
    const group = document.createElement('section');
    group.className = 'settings-group';
    group.setAttribute('aria-labelledby','sgSystem');
    group.innerHTML = '<div class="settings-group-hd"><h2 id="sgSystem">진단 및 테스트</h2></div>' +
      '<div class="settings-group-body"><div class="row" style="flex-wrap:wrap;gap:8px"></div></div>';
    for (const [id,label,action] of [
      ['btnHubCheck','허브 파일 무결성 검사',openIntegrityCheck],
      ['btnBugReport','버그 리포트',openBugReport],
      ['btnSandbox','Windows 샌드박스',e => openSandboxDialog(e.currentTarget)]
    ]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn-sm';
      button.id = id;
      button.textContent = label;
      button.onclick = action;
      group.querySelector('.row').append(button);
    }
    importPanel(group);
    view.querySelector('#settingsHubUpdateGroup').before(group);
  }
  window.HUB_INTEGRITY_UI = { openIntegrityCheck, openBugReport, mountSystem };
})();
