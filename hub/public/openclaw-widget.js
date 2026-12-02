(() => {
  'use strict';

  const DEFAULT_PORT = 4795;
  const POS_KEY = 'ccd.openclawFabPos';
  const PANEL_POS_KEY = 'ccd.openclawPanelPos';
  const SIZE_KEY = 'ccd.openclawPanelSize';
  const HIST_KEY = 'ccd.openclawChatHistory';
  const CLI_SESS_KEY = 'ccd.openclawCliSession';
  const ADV_KEY = 'ccd.openclawAdvanced';
  const FAB_SIZE = 46;
  const EDGE = 12;

  let open = false;
  let advOpen = false;
  let isRunning = false;
  let statusFailCount = 0;
  let controlBase = `http://127.0.0.1:${DEFAULT_PORT}`;
  let appInstalled = false;

  const style = document.createElement('style');
  style.textContent = `
    .oc-fab-wrap {
      position: fixed;
      left: 0;
      top: 0;
      z-index: 950;
      font-family: inherit;
      user-select: none;
    }
    .oc-fab {
      position: relative;
      width: ${FAB_SIZE}px;
      height: ${FAB_SIZE}px;
      padding: 0;
      border-radius: 50%;
      border: 1px solid var(--line-strong, rgba(15, 23, 42, 0.16));
      background: var(--popover, var(--panel, #ffffff));
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: grab;
      touch-action: none;
      box-shadow: 0 6px 18px rgba(15, 23, 42, 0.18);
      transition: border-color 120ms ease, transform 120ms ease;
    }
    .oc-fab:hover { border-color: var(--accent, #b24924); transform: scale(1.04); }
    .oc-fab.dragging { cursor: grabbing; transform: scale(1.06); transition: none; }
    .oc-fab img { width: 34px; height: 34px; object-fit: contain; pointer-events: none; display: block; }
    .oc-fab:focus-visible, .oc-panel button:focus-visible, .oc-panel textarea:focus-visible, .oc-panel input:focus-visible, .oc-panel select:focus-visible {
      outline: 2px solid var(--accent, #b24924);
      outline-offset: 2px;
    }
    .oc-dot {
      position: absolute;
      right: 2px;
      bottom: 2px;
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: var(--muted, #525c6b);
      border: 2px solid var(--popover, var(--panel, #ffffff));
      pointer-events: none;
    }
    .oc-dot.on { background: var(--ok, #136f3a); }
    .oc-dot.busy { background: var(--warn, #925604); }
    .oc-panel {
      position: fixed;
      z-index: 951;
      width: min(400px, calc(100vw - 24px));
      max-height: min(600px, calc(100vh - 24px));
      overflow-y: auto;
      background: var(--popover, var(--panel, #ffffff));
      color: var(--text, #11151c);
      border: 1px solid var(--line-strong, rgba(15, 23, 42, 0.16));
      border-radius: 12px;
      padding: 12px;
      box-shadow: 0 14px 36px rgba(15, 23, 42, 0.22);
      display: flex;
      flex-direction: column;
      gap: 8px;
      user-select: text;
    }
    .oc-panel.adv-open {
      width: min(760px, calc(100vw - 24px));
      max-height: calc(100vh - 24px);
    }
    .oc-panel.adv-open .oc-chat,
    .oc-panel.adv-open .oc-composer {
      display: none !important;
    }
    .oc-resize-grip {
      position: absolute;
      right: 3px;
      bottom: 3px;
      width: 14px;
      height: 14px;
      cursor: nwse-resize;
      opacity: 0.55;
      background: linear-gradient(135deg, transparent 50%, var(--muted, #525c6b) 50%, transparent 60%, var(--muted, #525c6b) 72%, transparent 80%);
      border-bottom-right-radius: 8px;
      touch-action: none;
    }
    .oc-resize-grip:hover { opacity: 1; }
    .oc-backdrop {
      display: none;
      position: fixed;
      inset: 0;
      z-index: 950;
      background: rgba(0, 0, 0, 0.56);
      backdrop-filter: blur(2px);
    }
    .oc-backdrop[hidden] { display: none !important; }
    .oc-panel[hidden], .oc-fab-wrap[hidden], .oc-adv[hidden] { display: none !important; }
    .oc-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 6px;
      cursor: grab;
      user-select: none;
      touch-action: none;
    }
    .oc-head.dragging { cursor: grabbing; }
    .oc-status-pill {
      font-size: 10px;
      font-weight: 700;
      padding: 2px 7px;
      border-radius: 999px;
      background: var(--panel2, #e9ecf2);
      color: var(--muted, #525c6b);
      white-space: nowrap;
      flex-shrink: 0;
    }
    .oc-status-pill.is-busy {
      background: rgba(245, 158, 11, 0.16);
      color: #b45309;
    }
    .oc-status-pill.is-ok {
      background: rgba(22, 163, 74, 0.14);
      color: #15803d;
    }
    .oc-status-pill.is-err {
      background: rgba(220, 38, 38, 0.14);
      color: #b91c1c;
    }
    .oc-head-title {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 13px;
      font-weight: 700;
      min-width: 0;
    }
    .oc-head-title img { width: 18px; height: 18px; object-fit: contain; flex-shrink: 0; }
    .oc-pill {
      font-size: 10px;
      font-weight: 600;
      padding: 2px 7px;
      border-radius: 999px;
      background: var(--panel2, #e9ecf2);
      color: var(--muted, #525c6b);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 115px;
    }
    .oc-row { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
    .oc-btn {
      border: 1px solid var(--line-strong, rgba(15, 23, 42, 0.16));
      background: var(--panel2, #e9ecf2);
      color: var(--text, #11151c);
      border-radius: 7px;
      padding: 5px 9px;
      min-height: 28px;
      font-size: 11px;
      font-weight: 600;
      cursor: pointer;
    }
    .oc-btn-close {
      min-width: 32px;
      padding: 5px 10px;
      font-size: 13px;
      line-height: 1;
    }
    .oc-btn:hover:not(:disabled) { border-color: var(--accent, #b24924); }
    .oc-btn[aria-expanded="true"] {
      border-color: var(--accent, #b24924);
      color: var(--accent, #b24924);
    }
    .oc-btn:disabled { opacity: 0.45; cursor: not-allowed; }
    .oc-btn-primary {
      background: var(--accent-fill, var(--accent, #b24924));
      border-color: var(--accent-fill, var(--accent, #b24924));
      color: var(--on-accent, #ffffff);
      padding: 6px 12px;
      font-size: 12px;
      min-height: 36px;
    }
    .oc-chat {
      flex: 1 1 auto;
      min-height: 170px;
      overflow-y: auto;
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 8px;
      border-radius: 8px;
      background: var(--bg, #f6f7f9);
      border: 1px solid var(--line, rgba(15, 23, 42, 0.085));
    }
    .oc-msg {
      max-width: 88%;
      padding: 7px 10px;
      border-radius: 10px;
      font-size: 12px;
      line-height: 1.45;
      white-space: pre-wrap;
      word-break: break-word;
    }
    .oc-msg.user {
      align-self: flex-end;
      background: var(--accent-fill, var(--accent, #b24924));
      color: var(--on-accent, #ffffff);
      border-bottom-right-radius: 3px;
    }
    .oc-msg.assistant {
      align-self: flex-start;
      background: var(--panel2, #e9ecf2);
      color: var(--text, #11151c);
      border-bottom-left-radius: 3px;
    }
    .oc-md { white-space: normal; }
    .oc-md h1, .oc-md h2, .oc-md h3, .oc-md h4 {
      margin: 6px 0 4px;
      font-size: 12.5px;
      font-weight: 700;
      line-height: 1.35;
    }
    .oc-md h1:first-child, .oc-md h2:first-child, .oc-md h3:first-child, .oc-md p:first-child { margin-top: 0; }
    .oc-md p { margin: 4px 0; }
    .oc-md ul, .oc-md ol { margin: 4px 0; padding-left: 16px; }
    .oc-md li { margin: 2px 0; }
    .oc-md code {
      font-family: ui-monospace, SFMono-Regular, Consolas, monospace;
      font-size: 11px;
      background: rgba(15, 23, 42, 0.08);
      padding: 1px 4px;
      border-radius: 4px;
    }
    .oc-md pre {
      margin: 6px 0;
      padding: 6px 8px;
      border-radius: 6px;
      background: rgba(15, 23, 42, 0.08);
      overflow-x: auto;
      white-space: pre;
    }
    .oc-md pre code { background: none; padding: 0; }
    .oc-md a { color: var(--accent, #b24924); text-decoration: underline; }
    .oc-approval {
      align-self: flex-start;
      max-width: 94%;
      padding: 8px 10px;
      border-radius: 10px;
      border: 1px solid var(--warn, #925604);
      background: rgba(243, 156, 18, 0.12);
      color: var(--text, #11151c);
      font-size: 12px;
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .oc-msg-meta {
      font-size: 10px;
      opacity: 0.78;
      margin-top: 3px;
    }
    .oc-empty {
      margin: auto;
      font-size: 12px;
      color: var(--muted, #525c6b);
      text-align: center;
    }
    .oc-composer {
      display: flex;
      gap: 6px;
      align-items: flex-end;
    }
    .oc-input, .oc-textarea, .oc-select {
      width: 100%;
      box-sizing: border-box;
      border: 1px solid var(--line-strong, rgba(15, 23, 42, 0.16));
      background: var(--panel, #ffffff);
      color: var(--text, #11151c);
      border-radius: 7px;
      padding: 6px 8px;
      font: inherit;
      font-size: 12px;
    }
    .oc-select {
      background: var(--panel2, #e9ecf2);
      font-weight: 600;
      cursor: pointer;
    }
    .oc-session-list {
      display: flex;
      flex-direction: column;
      gap: 3px;
      padding: 4px;
      border-radius: 8px;
      border: 1px solid var(--line, rgba(15, 23, 42, 0.085));
      background: var(--panel, #ffffff);
    }
    .oc-session-item {
      display: flex;
      align-items: center;
      gap: 6px;
      width: 100%;
      text-align: left;
      padding: 6px 8px;
      border-radius: 6px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--text, #11151c);
      font: inherit;
      font-size: 11px;
      cursor: pointer;
    }
    .oc-session-item:hover {
      background: var(--panel2, #e9ecf2);
    }
    .oc-session-item.is-selected {
      border-color: var(--accent, #b24924);
      background: rgba(178, 73, 36, 0.1);
      font-weight: 600;
    }
    .oc-session-item:focus-visible {
      outline: 2px solid var(--accent, #b24924);
      outline-offset: 1px;
    }
    .oc-session-badge {
      flex-shrink: 0;
      font-size: 10px;
      font-weight: 700;
      padding: 1px 6px;
      border-radius: 999px;
      background: var(--panel2, #e9ecf2);
      color: var(--muted, #525c6b);
    }
    .oc-session-badge.is-busy {
      background: rgba(22, 163, 74, 0.14);
      color: #15803d;
    }
    .oc-session-badge.is-idle {
      background: rgba(37, 99, 235, 0.12);
      color: #1d4ed8;
    }
    .oc-session-title {
      flex: 1 1 auto;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .oc-textarea { resize: vertical; }
    .oc-adv {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      align-items: start;
      padding: 10px;
      border-radius: 9px;
      background: var(--bg, #f6f7f9);
      border: 1px solid var(--line, rgba(15, 23, 42, 0.085));
    }
    .oc-adv-col {
      display: flex;
      flex-direction: column;
      gap: 10px;
      min-width: 0;
    }
    .oc-adv-group {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    .oc-adv-title {
      font-size: 11px;
      font-weight: 700;
      color: var(--muted, #525c6b);
      letter-spacing: 0.02em;
    }
    .oc-grid-2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
    }
    .oc-field {
      display: flex;
      flex-direction: column;
      gap: 3px;
      min-width: 0;
    }
    .oc-label {
      font-size: 11px;
      color: var(--muted, #525c6b);
    }
    .oc-adv textarea {
      min-height: 44px;
      flex-shrink: 0;
    }
    .oc-check {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 11px;
      color: var(--text, #11151c);
      cursor: pointer;
    }
    .oc-meta { font-size: 11px; color: var(--muted, #525c6b); }
    @media (max-width: 640px) {
      .oc-backdrop {
        display: block;
      }
      .oc-resize-grip { display: none; }
      .oc-panel,
      .oc-panel.adv-open {
        left: 10px !important;
        right: 10px !important;
        top: 10px !important;
        bottom: 10px !important;
        width: auto;
        height: calc(100dvh - 20px);
        max-height: none;
        overflow: hidden;
        border-radius: 14px;
        padding: 12px;
      }
      .oc-adv {
        grid-template-columns: 1fr;
        flex: 1 1 auto;
        overflow-y: auto;
      }
      .oc-grid-2 {
        grid-template-columns: 1fr;
      }
      .oc-btn, .oc-select {
        min-height: 36px;
        font-size: 12px;
      }
      .oc-btn-close {
        min-width: 38px;
      }
      .oc-input, .oc-textarea {
        font-size: 16px;
      }
      .oc-adv .oc-input, .oc-adv .oc-textarea {
        font-size: 13px;
      }
      .oc-chat {
        flex: 1 1 0%;
        min-height: 80px;
        max-height: none;
      }
      .oc-composer {
        flex-shrink: 0;
      }
    }
  `;
  document.head.appendChild(style);

  const wrap = document.createElement('div');
  wrap.className = 'oc-fab-wrap';
  wrap.innerHTML = `
    <button id="ocFab" type="button" class="oc-fab" title="OpenClaw 비서 (드래그하여 위치 이동)" aria-label="OpenClaw 비서" aria-expanded="false" aria-controls="ocPanel">
      <img src="/icon-openclaw.png?v=2" alt="OpenClaw" draggable="false" />
      <span id="ocDot" class="oc-dot"></span>
    </button>
  `;

  const backdropEl = document.createElement('div');
  backdropEl.id = 'ocBackdrop';
  backdropEl.className = 'oc-backdrop';
  backdropEl.hidden = true;

  const panelEl = document.createElement('div');
  panelEl.id = 'ocPanel';
  panelEl.className = 'oc-panel';
  panelEl.hidden = true;
  panelEl.setAttribute('role', 'dialog');
  panelEl.setAttribute('aria-label', 'OpenClaw 미니 채팅');
  panelEl.innerHTML = `
    <div class="oc-head">
      <span class="oc-head-title">
        <img src="/icon-openclaw.png?v=2" alt="" />
        <span>OpenClaw</span>
        <span id="ocActivePill" class="oc-pill">자동</span>
        <span id="ocGwStatePill" class="oc-status-pill">GW 확인중</span>
        <span id="ocRunStatePill" class="oc-status-pill">대기</span>
      </span>
      <div class="oc-row">
        <button id="ocCtrlStart" type="button" class="oc-btn" hidden>시작</button>
        <button id="ocGwToggle" type="button" class="oc-btn" hidden>GW 시작</button>
        <button id="ocBriefBtn" type="button" class="oc-btn" title="날씨·일정·메일 요약">☀ 브리핑</button>
        <button id="ocAdvToggle" type="button" class="oc-btn" aria-expanded="false">⚙ 고급</button>
        <button id="ocClose" type="button" class="oc-btn oc-btn-close" aria-label="닫기">✕</button>
      </div>
    </div>
    <div id="ocMeta" class="oc-meta" hidden></div>

    <div id="ocChat" class="oc-chat" aria-live="polite"></div>

    <div id="ocAdv" class="oc-adv" hidden>
      <div class="oc-adv-col">
        <div class="oc-adv-group">
          <div class="oc-adv-title">실행 CLI · 모델</div>
          <div class="oc-grid-2">
            <label class="oc-field">
              <span class="oc-label">CLI</span>
              <select id="ocEngine" class="oc-select">
                <option value="auto">자동 (Auto)</option>
                <option value="openclaw">OpenClaw</option>
                <option value="claude">Claude CLI</option>
                <option value="agy">Antigravity (agy)</option>
                <option value="codex">Codex CLI</option>
              </select>
            </label>
            <label class="oc-field">
              <span class="oc-label">성능 (Reasoning)</span>
              <select id="ocEffort" class="oc-select">
                <option value="">기본</option>
                <option value="low">빠름 (low)</option>
                <option value="medium">균형 (medium)</option>
                <option value="high">높음 (high)</option>
                <option value="max">최대 (max)</option>
              </select>
            </label>
            <label class="oc-field">
              <span class="oc-label">계정</span>
              <select id="ocAccount" class="oc-select">
                <option value="auto">자동 (여유 순)</option>
              </select>
            </label>
            <label class="oc-field">
              <span class="oc-label">모델 선택</span>
              <select id="ocModel" class="oc-select">
                <option value="">기본 모델</option>
              </select>
            </label>
          </div>
        </div>

        <div class="oc-adv-group">
          <div class="oc-adv-title">파일 · 산출물 첨부</div>
          <div class="oc-row" style="flex-wrap:nowrap;">
            <select id="ocArtifactSel" class="oc-select" style="flex:1 1 auto;">
              <option value="">세션 산출물 선택...</option>
            </select>
            <button id="ocAddArtifactBtn" type="button" class="oc-btn">첨부</button>
          </div>
          <div class="oc-row" style="justify-content:space-between;">
            <button id="ocPickFileBtn" type="button" class="oc-btn">+ PC 파일 찾기</button>
            <input id="ocFilePicker" type="file" multiple hidden />
            <span class="oc-meta" id="ocFileCount">첨부 0개</span>
          </div>
          <div id="ocAttachedFiles" class="oc-row"></div>
        </div>

        <div class="oc-adv-group">
          <div class="oc-adv-title">비서 메모리 · 외부 연동</div>
          <div class="oc-grid-2">
            <input id="ocMemName" type="text" class="oc-input" placeholder="호칭 (예: 경민님)" />
            <input id="ocMemCity" type="text" class="oc-input" placeholder="기준 도시 (예: 서울)" />
          </div>
          <div class="oc-row" style="flex-wrap:nowrap;">
            <input id="ocMemNote" type="text" class="oc-input" style="flex:1 1 auto;" placeholder="기억할 규칙/선호 추가..." />
            <button id="ocMemSaveBtn" type="button" class="oc-btn">저장</button>
          </div>
          <div class="oc-row" style="justify-content:space-between;">
            <span class="oc-meta" id="ocGmailStatus">Gmail: 확인 중</span>
            <div class="oc-row">
              <button id="ocGmailBtn" type="button" class="oc-btn">연결</button>
              <button id="ocGmailReadBtn" type="button" class="oc-btn" hidden>읽기</button>
            </div>
          </div>
          <div class="oc-row" style="justify-content:space-between;">
            <span class="oc-meta" id="ocNaverStatus">네이버: 확인 중</span>
            <div class="oc-row">
              <button id="ocNaverBtn" type="button" class="oc-btn">연결</button>
              <button id="ocNaverReadBtn" type="button" class="oc-btn" hidden>읽기</button>
            </div>
          </div>
        </div>

        <div class="oc-adv-group">
          <div class="oc-adv-title">대화 관리</div>
          <label class="oc-check">
            <input id="ocSendHistory" type="checkbox" checked />
            <span>끌어온/이전 대화 내역 이어서 전달</span>
          </label>
          <div class="oc-row" style="justify-content:space-between;">
            <button id="ocAddHistBtn" type="button" class="oc-btn">+ 대화 메모 추가</button>
            <button id="ocClearChat" type="button" class="oc-btn">대화 비우기</button>
          </div>
        </div>
      </div>

      <div class="oc-adv-col">
        <div class="oc-adv-group">
          <div class="oc-adv-title">활성 · 유휴 세션 대화 끌어오기</div>
          <input id="ocPullSession" type="hidden" value="" />
          <div id="ocPullSessionList" class="oc-session-list" role="listbox" aria-label="활성 · 유휴 세션 목록"></div>
          <div class="oc-row" style="justify-content:space-between;">
            <span class="oc-meta" id="ocPullSummary">활성 0 · 전체 0</span>
            <div class="oc-row">
              <button id="ocPullPrev" type="button" class="oc-btn" aria-label="이전 페이지">◀</button>
              <span class="oc-meta" id="ocPullPage">1 / 1</span>
              <button id="ocPullNext" type="button" class="oc-btn" aria-label="다음 페이지">▶</button>
              <button id="ocPullBtn" type="button" class="oc-btn oc-btn-primary" style="min-height:28px;padding:4px 10px;font-size:11px;">끌어오기</button>
            </div>
          </div>
        </div>

        <div class="oc-adv-group">
          <div class="oc-adv-title">비서 빠른 실행 (승인 게이트 포함)</div>
          <div class="oc-row" style="justify-content:space-between;">
            <button id="ocComposeMailBtn" type="button" class="oc-btn">✉ 메일 발송(승인 후)</button>
            <button id="ocMakeDocBtn" type="button" class="oc-btn">📄 문서 생성</button>
          </div>
        </div>
      </div>
    </div>

    <div class="oc-composer">
      <textarea id="ocPrompt" class="oc-textarea" rows="2" placeholder="OpenClaw에게 요청할 내용을 입력하세요 (Enter 전송)"></textarea>
      <button id="ocRun" type="button" class="oc-btn oc-btn-primary">전송</button>
    </div>
    <div id="ocResizeGrip" class="oc-resize-grip" title="드래그하여 창 크기 조절 (더블클릭: 기본 크기)"></div>
  `;
  document.body.appendChild(wrap);
  document.body.appendChild(backdropEl);
  document.body.appendChild(panelEl);

  const $ = (id) => document.getElementById(id);

  function loadJson(key, fallback) {
    try {
      const v = JSON.parse(localStorage.getItem(key) || 'null');
      return v ?? fallback;
    } catch {
      return fallback;
    }
  }
  function saveJson(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch {}
  }

  let chatHistory = loadJson(HIST_KEY, []);
  if (!Array.isArray(chatHistory)) chatHistory = [];
  const advSettings = loadJson(ADV_KEY, {
    engine: 'auto',
    effort: '',
    model: '',
    accountId: 'auto',
    sendHistory: true,
  });
  $('ocEngine').value = advSettings.engine || 'auto';
  $('ocEffort').value = advSettings.effort || '';
  $('ocModel').value = advSettings.model || '';
  $('ocAccount').value = advSettings.accountId || 'auto';
  $('ocSendHistory').checked = advSettings.sendHistory !== false;

  let cachedAccounts = { claude: [], codex: [], agy: [] };
  let cachedCliOptions = null;

  async function ensureCliOptions() {
    if (cachedCliOptions && Object.keys(cachedCliOptions).length) return cachedCliOptions;
    const dc = window.HUB_DIRECT_CLI;
    try {
      const fromDirect = dc?.getCliOptions ? await dc.getCliOptions() : null;
      if (fromDirect && typeof fromDirect === 'object' && Object.keys(fromDirect).length) {
        cachedCliOptions = fromDirect;
        return cachedCliOptions;
      }
    } catch {}
    try {
      const r = await hubFetchJson('/api/projects/cli-options');
      if (r && typeof r === 'object') cachedCliOptions = r.options || r;
    } catch {}
    return cachedCliOptions || {};
  }

  function renderModelsAndEfforts() {
    const modSel = $('ocModel');
    const effSel = $('ocEffort');
    const saved = loadJson(ADV_KEY, {});
    const prevMod = modSel.value || saved.model || '';
    const prevEff = effSel.value || saved.effort || '';
    const eng = $('ocEngine').value || 'auto';
    const dc = window.HUB_DIRECT_CLI;
    const opts = cachedCliOptions || {};

    if (dc?.buildModelOptionsHTML && eng !== 'auto' && eng !== 'openclaw') {
      modSel.innerHTML = dc.buildModelOptionsHTML(eng, opts, prevMod);
    } else {
      modSel.innerHTML = '<option value="">자동 기본 모델</option>';
      const seen = new Set(['']);
      const agents = eng === 'auto' ? ['claude', 'agy', 'codex'] : [eng];
      for (const ag of agents) {
        const list = Array.isArray(opts?.[ag]?.models) ? opts[ag].models : [];
        for (const m of list) {
          const id = String(m?.id || '').trim();
          if (!id || seen.has(id)) continue;
          seen.add(id);
          const opt = document.createElement('option');
          opt.value = id;
          opt.textContent = eng === 'auto' ? `[${ag}] ${m.label || id}` : (m.label || id);
          modSel.appendChild(opt);
        }
      }
      if (prevMod && !seen.has(prevMod)) {
        const customOpt = document.createElement('option');
        customOpt.value = prevMod;
        customOpt.textContent = prevMod;
        modSel.appendChild(customOpt);
      }
      modSel.value = prevMod;
    }

    if (dc?.buildEffortOptionsHTML && eng !== 'auto' && eng !== 'openclaw') {
      effSel.innerHTML = dc.buildEffortOptionsHTML(prevEff, eng, opts);
      if (prevEff === '' && [...effSel.options].some((o) => o.value === '')) effSel.value = '';
    } else {
      effSel.innerHTML = [
        '<option value="">기본</option>',
        '<option value="low">빠름 (low)</option>',
        '<option value="medium">균형 (medium)</option>',
        '<option value="high">깊게 (high)</option>',
        '<option value="xhigh">최고 (xhigh)</option>',
        '<option value="max">최대 (max)</option>',
      ].join('');
      if ([...effSel.options].some((o) => o.value === prevEff)) effSel.value = prevEff;
    }
  }

  function updateActivePill() {
    const eng = $('ocEngine').value || 'auto';
    const eff = $('ocEffort').value || '';
    const mod = $('ocModel').value || '';
    const parts = [eng === 'auto' ? '자동' : eng];
    if (mod) parts.push(mod);
    else if (eff) parts.push(eff);
    $('ocActivePill').textContent = parts.join(' · ');
  }

  function renderAccounts() {
    const sel = $('ocAccount');
    const savedAcc = loadJson(ADV_KEY, {}).accountId;
    const prev = sel.value && sel.value !== 'auto' ? sel.value : savedAcc || 'auto';
    const eng = $('ocEngine').value || 'auto';
    sel.innerHTML = '<option value="auto">자동 (여유 순)</option>';
    const list =
      eng === 'claude'
        ? cachedAccounts.claude || []
        : eng === 'codex'
          ? cachedAccounts.codex || []
          : eng === 'agy'
            ? (cachedAccounts.agy?.length ? cachedAccounts.agy : [{ id: 'default', label: 'Antigravity (this PC)' }])
            : [
                ...(cachedAccounts.claude || []).map((a) => ({ ...a, tag: 'claude' })),
                ...(cachedAccounts.agy || []).map((a) => ({ ...a, tag: 'agy' })),
                ...(cachedAccounts.codex || []).map((a) => ({ ...a, tag: 'codex' })),
              ];
    for (const a of list) {
      const opt = document.createElement('option');
      opt.value = a.id;
      const pct = a.pctWeek !== null && a.pctWeek !== undefined ? ` (${a.pctWeek}%)` : a.error ? ' (!)' : '';
      opt.textContent = `${a.tag ? `[${a.tag}] ` : ''}${a.label}${pct}`;
      sel.appendChild(opt);
    }
    if ([...sel.options].some((o) => o.value === prev)) sel.value = prev;
    else sel.value = 'auto';
  }

  function saveAdv() {
    saveJson(ADV_KEY, {
      engine: $('ocEngine').value || 'auto',
      effort: $('ocEffort').value || '',
      model: $('ocModel').value || '',
      accountId: $('ocAccount').value || 'auto',
      sendHistory: $('ocSendHistory').checked,
    });
    updateActivePill();
  }

  renderModelsAndEfforts();
  $('ocModel').value = advSettings.model || '';
  updateActivePill();
  ensureCliOptions().then(() => {
    renderModelsAndEfforts();
    updateActivePill();
  });
  let cliSession = loadJson(CLI_SESS_KEY, null);

  function clearCliSession() {
    cliSession = null;
    saveJson(CLI_SESS_KEY, null);
  }

  $('ocEngine').addEventListener('change', () => { clearCliSession(); renderModelsAndEfforts(); renderAccounts(); saveAdv(); });
  $('ocModel').addEventListener('change', () => { clearCliSession(); saveAdv(); });
  ['ocEffort', 'ocAccount', 'ocSendHistory'].forEach((id) => {
    $(id).addEventListener('change', saveAdv);
  });

  function escHtml(s) {
    return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function renderInlineMd(line) {
    let out = escHtml(line);
    out = out.replace(/`([^`]+)`/g, (_, code) => `<code>${code}</code>`);
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
    return out;
  }

  function renderMarkdownSafe(md) {
    const src = String(md || '').replace(/\r\n/g, '\n');
    const blocks = [];
    const withTokens = src.replace(/```[^\n]*\n([\s\S]*?)```/g, (_, code) => {
      const idx = blocks.length;
      blocks.push(`<pre><code>${escHtml(code.replace(/\n$/, ''))}</code></pre>`);
      return `\n@@CODEBLOCK_${idx}@@\n`;
    });

    const lines = withTokens.split('\n');
    const html = [];
    let listType = null;
    const closeList = () => {
      if (listType) { html.push(`</${listType}>`); listType = null; }
    };

    for (const raw of lines) {
      const line = raw.trimEnd();
      const cbMatch = line.match(/^@@CODEBLOCK_(\d+)@@$/);
      if (cbMatch) {
        closeList();
        html.push(blocks[Number(cbMatch[1])] || '');
        continue;
      }
      const hMatch = line.match(/^(#{1,4})\s+(.+)$/);
      if (hMatch) {
        closeList();
        const tag = `h${hMatch[1].length}`;
        html.push(`<${tag}>${renderInlineMd(hMatch[2])}</${tag}>`);
        continue;
      }
      const ulMatch = line.match(/^[-*]\s+(.+)$/);
      if (ulMatch) {
        if (listType !== 'ul') { closeList(); html.push('<ul>'); listType = 'ul'; }
        html.push(`<li>${renderInlineMd(ulMatch[1])}</li>`);
        continue;
      }
      const olMatch = line.match(/^\d+\.\s+(.+)$/);
      if (olMatch) {
        if (listType !== 'ol') { closeList(); html.push('<ol>'); listType = 'ol'; }
        html.push(`<li>${renderInlineMd(olMatch[1])}</li>`);
        continue;
      }
      closeList();
      if (!line.trim()) continue;
      html.push(`<p>${renderInlineMd(line)}</p>`);
    }
    closeList();
    return html.join('');
  }

  function renderChat() {
    const box = $('ocChat');
    box.innerHTML = '';
    if (!chatHistory.length) {
      const empty = document.createElement('div');
      empty.className = 'oc-empty';
      empty.textContent = 'OpenClaw 비서와 대화를 시작해 보세요.';
      box.appendChild(empty);
      return;
    }
    for (const msg of chatHistory) {
      const el = document.createElement('div');
      el.className = `oc-msg ${msg.role === 'user' ? 'user' : 'assistant'}`;
      if (msg.role === 'user') {
        el.textContent = msg.text || '';
      } else {
        const body = document.createElement('div');
        body.className = 'oc-md';
        body.innerHTML = renderMarkdownSafe(msg.text || '');
        el.appendChild(body);
      }
      if (Array.isArray(msg.images) && msg.images.length) {
        for (const src of msg.images) {
          const img = document.createElement('img');
          img.src = src;
          img.alt = '스크린샷';
          img.style.cssText = 'max-width:100%;border-radius:8px;margin-top:6px;display:block;border:1px solid var(--line,rgba(15,23,42,0.1));cursor:pointer;';
          img.onclick = () => window.open(src, '_blank', 'noopener');
          el.appendChild(img);
        }
      }
      if (msg.meta) {
        const meta = document.createElement('div');
        meta.className = 'oc-msg-meta';
        meta.textContent = msg.meta;
        el.appendChild(meta);
      }
      box.appendChild(el);
    }
    box.scrollTop = box.scrollHeight;
  }

  let pendingWidgetEvents = [];

  function appendChat(role, text, meta = '', syncToCli = false, images = []) {
    const cleanText = String(text || '').slice(0, 12000);
    const cleanImgs = Array.isArray(images) ? images.slice(0, 4) : [];
    chatHistory.push({ role, text: cleanText, meta, images: cleanImgs, at: Date.now() });
    chatHistory = chatHistory.slice(-40);
    saveJson(HIST_KEY, chatHistory);
    renderChat();
    if (syncToCli && cleanText) {
      pendingWidgetEvents.push(`[${meta || '위젯 실행 결과'}]\n${cleanText.slice(0, 3000)}`);
      if (pendingWidgetEvents.length > 6) pendingWidgetEvents = pendingWidgetEvents.slice(-6);
    }
  }

  renderChat();

  function clampPos(x, y) {
    const maxX = Math.max(EDGE, window.innerWidth - FAB_SIZE - EDGE);
    const maxY = Math.max(EDGE, window.innerHeight - FAB_SIZE - EDGE);
    return {
      x: Math.min(Math.max(EDGE, Math.round(x)), maxX),
      y: Math.min(Math.max(EDGE, Math.round(y)), maxY),
    };
  }

  let fabPos = (() => {
    const saved = loadJson(POS_KEY, null);
    if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) return clampPos(saved.x, saved.y);
    return clampPos(window.innerWidth - FAB_SIZE - 18, 56);
  })();

  let panelSizes = loadJson(SIZE_KEY, { chat: null, adv: null });
  let panelPos = loadJson(PANEL_POS_KEY, null);

  function applyPanelSize() {
    const panel = $('ocPanel');
    if (!panel || panel.hidden) return;
    if (window.innerWidth <= 640) {
      panel.style.width = '';
      panel.style.height = '';
      return;
    }
    const mode = advOpen ? 'adv' : 'chat';
    const saved = panelSizes?.[mode];
    const minW = advOpen ? 540 : 340;
    const maxW = Math.max(minW, window.innerWidth - 24);
    const maxH = Math.max(340, window.innerHeight - 24);
    if (saved && Number.isFinite(saved.w)) {
      panel.style.width = `${Math.min(Math.max(minW, Math.round(saved.w)), maxW)}px`;
    } else {
      panel.style.width = '';
    }
    if (saved && Number.isFinite(saved.h)) {
      panel.style.height = `${Math.min(Math.max(340, Math.round(saved.h)), maxH)}px`;
    } else {
      panel.style.height = '';
    }
  }

  function positionPanel() {
    const panel = $('ocPanel');
    if (panel.hidden) return;
    applyPanelSize();
    if (window.innerWidth <= 640) {
      panel.style.left = '';
      panel.style.top = '';
      return;
    }
    const mode = advOpen ? 'adv' : 'chat';
    const savedW = panelSizes?.[mode]?.w;
    const defaultW = advOpen ? 760 : 400;
    const pw = Math.min(Number.isFinite(savedW) ? savedW : defaultW, window.innerWidth - 24);
    const ph = panel.offsetHeight || 420;
    let left;
    let top;
    if (panelPos && Number.isFinite(panelPos.left) && Number.isFinite(panelPos.top)) {
      left = Math.min(Math.max(EDGE, panelPos.left), Math.max(EDGE, window.innerWidth - pw - EDGE));
      top = Math.min(Math.max(EDGE, panelPos.top), Math.max(EDGE, window.innerHeight - ph - EDGE));
    } else {
      left = fabPos.x + FAB_SIZE - pw;
      if (left < EDGE) left = fabPos.x;
      if (left + pw > window.innerWidth - EDGE) left = window.innerWidth - pw - EDGE;
      top = fabPos.y + FAB_SIZE + 8;
      if (top + ph > window.innerHeight - EDGE && fabPos.y - ph - 8 >= EDGE) {
        top = fabPos.y - ph - 8;
      }
    }
    panel.style.left = `${Math.max(EDGE, Math.round(left))}px`;
    panel.style.top = `${Math.max(EDGE, Math.round(top))}px`;
  }

  function applyPos(pos, save = false) {
    fabPos = clampPos(pos.x, pos.y);
    wrap.style.transform = `translate3d(${fabPos.x}px, ${fabPos.y}px, 0)`;
    if (save) saveJson(POS_KEY, fabPos);
    positionPanel();
  }

  applyPos(fabPos, false);
  window.addEventListener('resize', () => applyPos(fabPos, false));

  let dragState = null;
  $('ocFab').addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    dragState = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, origX: fabPos.x, origY: fabPos.y, moved: false };
  });
  window.addEventListener('pointermove', (e) => {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const dx = e.clientX - dragState.startX;
    const dy = e.clientY - dragState.startY;
    if (!dragState.moved && Math.hypot(dx, dy) > 5) {
      dragState.moved = true;
      $('ocFab').classList.add('dragging');
      try { $('ocFab').setPointerCapture(e.pointerId); } catch {}
    }
    if (dragState.moved) applyPos({ x: dragState.origX + dx, y: dragState.origY + dy }, false);
  });
  function endDrag(e) {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const wasMoved = dragState.moved;
    $('ocFab').classList.remove('dragging');
    try { $('ocFab').releasePointerCapture(e.pointerId); } catch {}
    dragState = null;
    if (wasMoved) applyPos(fabPos, true);
    else if (e.type === 'pointerup') toggle();
  }
  window.addEventListener('pointerup', endDrag);
  window.addEventListener('pointercancel', endDrag);

  let resizeState = null;
  $('ocResizeGrip')?.addEventListener('pointerdown', (e) => {
    if (window.innerWidth <= 640 || (e.button !== 0 && e.pointerType === 'mouse')) return;
    e.preventDefault();
    const rect = $('ocPanel').getBoundingClientRect();
    resizeState = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, startW: rect.width, startH: rect.height };
    try { $('ocResizeGrip').setPointerCapture(e.pointerId); } catch {}
  });
  window.addEventListener('pointermove', (e) => {
    if (!resizeState || e.pointerId !== resizeState.pointerId) return;
    const panel = $('ocPanel');
    const minW = advOpen ? 540 : 340;
    const maxW = Math.max(minW, window.innerWidth - 24);
    const maxH = Math.max(340, window.innerHeight - 24);
    const w = Math.min(Math.max(minW, Math.round(resizeState.startW + (e.clientX - resizeState.startX))), maxW);
    const h = Math.min(Math.max(340, Math.round(resizeState.startH + (e.clientY - resizeState.startY))), maxH);
    panel.style.width = `${w}px`;
    panel.style.height = `${h}px`;
    const mode = advOpen ? 'adv' : 'chat';
    panelSizes = { ...(panelSizes || {}), [mode]: { w, h } };
  });
  function endResize(e) {
    if (!resizeState || e.pointerId !== resizeState.pointerId) return;
    try { $('ocResizeGrip')?.releasePointerCapture(e.pointerId); } catch {}
    resizeState = null;
    saveJson(SIZE_KEY, panelSizes);
    positionPanel();
  }
  window.addEventListener('pointerup', endResize);
  window.addEventListener('pointercancel', endResize);
  $('ocResizeGrip')?.addEventListener('dblclick', () => {
    const mode = advOpen ? 'adv' : 'chat';
    panelSizes = { ...(panelSizes || {}), [mode]: null };
    saveJson(SIZE_KEY, panelSizes);
    positionPanel();
  });

  let panelDrag = null;
  panelEl.querySelector('.oc-head')?.addEventListener('pointerdown', (e) => {
    if (window.innerWidth <= 640 || (e.button !== 0 && e.pointerType === 'mouse')) return;
    if (e.target?.closest?.('button, a, input, select')) return;
    const rect = $('ocPanel').getBoundingClientRect();
    panelDrag = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, origLeft: rect.left, origTop: rect.top };
    panelEl.querySelector('.oc-head')?.classList.add('dragging');
    try { panelEl.querySelector('.oc-head')?.setPointerCapture(e.pointerId); } catch {}
  });
  window.addEventListener('pointermove', (e) => {
    if (!panelDrag || e.pointerId !== panelDrag.pointerId) return;
    const panel = $('ocPanel');
    const pw = panel.offsetWidth || 400;
    const ph = panel.offsetHeight || 420;
    const left = Math.min(Math.max(EDGE, Math.round(panelDrag.origLeft + (e.clientX - panelDrag.startX))), Math.max(EDGE, window.innerWidth - pw - EDGE));
    const top = Math.min(Math.max(EDGE, Math.round(panelDrag.origTop + (e.clientY - panelDrag.startY))), Math.max(EDGE, window.innerHeight - ph - EDGE));
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
    panelPos = { left, top };
  });
  function endPanelDrag(e) {
    if (!panelDrag || e.pointerId !== panelDrag.pointerId) return;
    panelEl.querySelector('.oc-head')?.classList.remove('dragging');
    try { panelEl.querySelector('.oc-head')?.releasePointerCapture(e.pointerId); } catch {}
    panelDrag = null;
    if (panelPos) saveJson(PANEL_POS_KEY, panelPos);
  }
  window.addEventListener('pointerup', endPanelDrag);
  window.addEventListener('pointercancel', endPanelDrag);
  panelEl.querySelector('.oc-head')?.addEventListener('dblclick', (e) => {
    if (e.target?.closest?.('button, a, input, select')) return;
    panelPos = null;
    saveJson(PANEL_POS_KEY, null);
    positionPanel();
  });

  function getHubState() {
    if (typeof state !== 'undefined' && state) return state;
    return window.state || null;
  }

  let attachedFiles = [];

  function renderAttachedFiles() {
    const box = $('ocAttachedFiles');
    const count = $('ocFileCount');
    if (count) count.textContent = `첨부 ${attachedFiles.length}개`;
    if (!box) return;
    box.innerHTML = '';
    for (const f of attachedFiles) {
      const chip = document.createElement('span');
      chip.className = 'oc-pill';
      chip.style.maxWidth = '100%';
      chip.style.display = 'inline-flex';
      chip.style.alignItems = 'center';
      chip.style.gap = '4px';
      const lbl = document.createElement('span');
      lbl.textContent = f.name || f.path.split(/[\\/]/).pop();
      lbl.title = f.path;
      const rm = document.createElement('button');
      rm.type = 'button';
      rm.textContent = '×';
      rm.style.cssText = 'border:none;background:none;color:inherit;cursor:pointer;padding:0 2px;font-weight:700;';
      rm.onclick = () => {
        attachedFiles = attachedFiles.filter((x) => x.path !== f.path);
        renderAttachedFiles();
      };
      chip.append(lbl, rm);
      box.appendChild(chip);
    }
  }

  async function refreshSessionArtifacts() {
    const sel = $('ocArtifactSel');
    if (!sel) return;
    sel.innerHTML = '<option value="">세션 산출물 선택...</option>';
    let sid = '', termId = '';
    const raw = $('ocPullSession')?.value;
    if (raw) {
      try {
        const info = JSON.parse(raw);
        sid = info.sid || '';
        termId = info.termId || '';
      } catch {}
    }
    try {
      const qs = new URLSearchParams();
      if (sid) qs.set('session', sid);
      if (termId) qs.set('term', String(termId));
      const r = await hubFetchJson(`/api/artifacts?${qs}`);
      const items = Array.isArray(r?.items) ? r.items : [];
      for (const it of items) {
        if (!it?.path) continue;
        const opt = document.createElement('option');
        opt.value = it.path;
        opt.textContent = it.title || it.name || it.path.split(/[\\/]/).pop();
        sel.appendChild(opt);
      }
    } catch {}
  }

  $('ocPullSession')?.addEventListener('change', refreshSessionArtifacts);

  $('ocAddArtifactBtn')?.addEventListener('click', () => {
    const p = $('ocArtifactSel')?.value;
    if (!p) return;
    if (!attachedFiles.some((x) => x.path === p)) {
      attachedFiles.push({ path: p, name: p.split(/[\\/]/).pop() });
      renderAttachedFiles();
    }
  });

  function getSelectedSessionCwd() {
    const raw = $('ocPullSession')?.value;
    const s = getHubState();
    if (raw && s) {
      try {
        const info = JSON.parse(raw);
        if (info.termId && Array.isArray(s.terms)) {
          const t = s.terms.find((x) => x && x.id === info.termId);
          if (t?.cwd) return t.cwd;
        }
        if (info.sid && Array.isArray(s.recent)) {
          const r = s.recent.find((x) => x && x.sessionId === info.sid);
          if (r?.cwd) return r.cwd;
        }
      } catch {}
    }
    return '';
  }

  $('ocPickFileBtn')?.addEventListener('click', () => $('ocFilePicker')?.click());
  $('ocFilePicker')?.addEventListener('change', async (e) => {
    const list = [...(e.target?.files || [])];
    if (!list.length) return;
    const btn = $('ocPickFileBtn');
    const prevLabel = btn ? btn.textContent : '';
    if (btn) btn.disabled = true;
    const cwd = getSelectedSessionCwd();
    const tok = getHubToken();
    try {
      for (let i = 0; i < list.length; i++) {
        const f = list[i];
        if (btn) btn.textContent = `추가 중... (${i + 1}/${list.length})`;
        let resolved = '';
        if (f.size > 0) {
          try {
            const r = await hubFetchJson('/api/locate', {
              method: 'POST',
              body: { name: f.name, size: f.size, mtime: f.lastModified, cwd },
            });
            resolved = r?.path || r?.matches?.[0] || '';
          } catch {}
        }
        if (!resolved) {
          try {
            const up = await fetch(`/api/upload?name=${encodeURIComponent(f.name)}`, {
              method: 'POST',
              headers: tok ? { 'x-token': tok } : {},
              body: f,
            });
            if (up.ok) {
              const u = await up.json().catch(() => null);
              resolved = u?.path || '';
            }
          } catch {}
        }
        if (resolved && !attachedFiles.some((x) => x.path === resolved)) {
          attachedFiles.push({ path: resolved, name: f.name });
        }
      }
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = prevLabel || '+ PC 파일 찾기';
      }
      e.target.value = '';
      renderAttachedFiles();
    }
  });

  let pullSessionPage = 0;
  const PULL_PAGE_SIZE = 10;
  let allPullSessions = [];

  function isOpenClawInternalSession(item) {
    if (!item) return false;
    const cwd = String(item.cwd || '');
    if (/[\\/]ccd-openclaw(?:[\\/]|$)/i.test(cwd)) return true;
    const txt = `${item.title || ''} ${item.firstPrompt || ''}`;
    return /\[OpenClaw 비서 시스템 지침\]|\[CHBot 기능 목록/.test(txt);
  }

  function buildPullSessionList() {
    const s = getHubState();
    const activeBusy = [];
    const activeIdle = [];
    const recentIdle = [];
    const seenSid = new Set();

    if (s && Array.isArray(s.terms)) {
      for (const t of s.terms) {
        if (!t || (t.exited !== null && t.exited !== undefined) || isOpenClawInternalSession(t)) continue;
        const sid = typeof resolveTermSessionId === 'function' ? resolveTermSessionId(t) : (t.sessionId || '');
        if (sid) seenSid.add(sid);
        const st = typeof termStateOf === 'function' ? termStateOf(t) : (t.busy ? 'busy' : 'idle');
        const isBusy = st === 'busy';
        const title = t.title || t.projectName || t.agent || `터미널 ${t.id}`;
        const item = {
          val: JSON.stringify({ kind: 'term', termId: t.id, sid: sid || '', label: title }),
          badge: isBusy ? '실행중' : '대기',
          badgeClass: isBusy ? 'is-busy' : 'is-idle',
          title: String(title),
        };
        if (isBusy) activeBusy.push(item);
        else activeIdle.push(item);
      }
    }

    if (s && Array.isArray(s.sessions)) {
      for (const c of s.sessions) {
        if (!c || isOpenClawInternalSession(c)) continue;
        const sid = c.sessionId || '';
        if (sid && seenSid.has(sid)) continue;
        if (sid) seenSid.add(sid);
        const st = typeof consoleStateOf === 'function' ? consoleStateOf(c) : (c.busy ? 'busy' : 'idle');
        const isBusy = st === 'busy';
        const title = c.title || c.projectName || c.agent || `콘솔 ${c.pid}`;
        const item = {
          val: JSON.stringify({ kind: 'con', pid: c.pid, sid: sid || '', label: title }),
          badge: isBusy ? '실행중' : '대기',
          badgeClass: isBusy ? 'is-busy' : 'is-idle',
          title: String(title),
        };
        if (isBusy) activeBusy.push(item);
        else activeIdle.push(item);
      }
    }

    if (s && Array.isArray(s.recent)) {
      for (const r of s.recent) {
        if (!r || !r.sessionId || seenSid.has(r.sessionId) || isOpenClawInternalSession(r)) continue;
        seenSid.add(r.sessionId);
        const title = r.title || r.firstPrompt || r.projectName || r.sessionId.slice(0, 8);
        recentIdle.push({
          val: JSON.stringify({ kind: 'session', sid: r.sessionId, label: title }),
          badge: '유휴',
          badgeClass: 'is-recent',
          title: String(title),
        });
      }
    }

    allPullSessions = [...activeBusy, ...activeIdle, ...recentIdle];
    return { activeCount: activeBusy.length + activeIdle.length, totalCount: allPullSessions.length };
  }

  function selectPullSession(val) {
    const selInput = $('ocPullSession');
    if (selInput) selInput.value = val || '';
    const listEl = $('ocPullSessionList');
    if (listEl) {
      for (const btn of listEl.querySelectorAll('.oc-session-item')) {
        const active = btn.dataset.val === val;
        btn.classList.toggle('is-selected', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      }
    }
  }

  function renderPullSessions() {
    const selInput = $('ocPullSession');
    const listEl = $('ocPullSessionList');
    if (!selInput || !listEl) return;
    const prev = selInput.value;
    const { activeCount, totalCount } = buildPullSessionList();
    const totalPages = Math.max(1, Math.ceil(totalCount / PULL_PAGE_SIZE));
    if (pullSessionPage >= totalPages) pullSessionPage = totalPages - 1;
    if (pullSessionPage < 0) pullSessionPage = 0;

    if ($('ocPullSummary')) $('ocPullSummary').textContent = `활성 ${activeCount} · 전체 ${totalCount}`;
    if ($('ocPullPage')) $('ocPullPage').textContent = `${pullSessionPage + 1} / ${totalPages}`;
    if ($('ocPullPrev')) $('ocPullPrev').disabled = pullSessionPage <= 0;
    if ($('ocPullNext')) $('ocPullNext').disabled = pullSessionPage >= totalPages - 1;

    listEl.innerHTML = '';
    const slice = allPullSessions.slice(pullSessionPage * PULL_PAGE_SIZE, (pullSessionPage + 1) * PULL_PAGE_SIZE);
    if (!slice.length) {
      selInput.value = '';
      const empty = document.createElement('div');
      empty.className = 'oc-meta';
      empty.style.padding = '8px';
      empty.style.textAlign = 'center';
      empty.textContent = '불러올 수 있는 세션이 없습니다.';
      listEl.appendChild(empty);
      return;
    }

    const nextSelected = slice.some((it) => it.val === prev) ? prev : slice[0].val;
    selInput.value = nextSelected;

    for (const it of slice) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'oc-session-item';
      btn.setAttribute('role', 'option');
      btn.dataset.val = it.val;
      const isSelected = it.val === nextSelected;
      btn.classList.toggle('is-selected', isSelected);
      btn.setAttribute('aria-selected', isSelected ? 'true' : 'false');
      btn.title = `[${it.badge}] ${it.title}`;

      const badge = document.createElement('span');
      badge.className = `oc-session-badge ${it.badgeClass}`;
      badge.textContent = it.badge;

      const title = document.createElement('span');
      title.className = 'oc-session-title';
      title.textContent = it.title;

      btn.append(badge, title);
      btn.addEventListener('click', () => {
        selectPullSession(it.val);
        refreshSessionArtifacts();
      });
      btn.addEventListener('dblclick', () => {
        selectPullSession(it.val);
        pullSelectedSession();
      });
      listEl.appendChild(btn);
    }
  }

  $('ocPullPrev')?.addEventListener('click', () => {
    if (pullSessionPage > 0) {
      pullSessionPage -= 1;
      renderPullSessions();
      refreshSessionArtifacts();
    }
  });
  $('ocPullNext')?.addEventListener('click', () => {
    const totalPages = Math.max(1, Math.ceil(allPullSessions.length / PULL_PAGE_SIZE));
    if (pullSessionPage < totalPages - 1) {
      pullSessionPage += 1;
      renderPullSessions();
      refreshSessionArtifacts();
    }
  });

  function extractMsgText(m) {
    if (!m) return '';
    if (typeof m.text === 'string' && m.text.trim()) return m.text.trim();
    if (typeof m.content === 'string' && m.content.trim()) return m.content.trim();
    if (Array.isArray(m.parts)) {
      return m.parts.map((p) => (typeof p?.text === 'string' ? p.text : '')).filter(Boolean).join('\n').trim();
    }
    return '';
  }

  async function pullSelectedSession() {
    const raw = $('ocPullSession').value;
    if (!raw) return;
    let info;
    try { info = JSON.parse(raw); } catch { return; }
    const btn = $('ocPullBtn');
    btn.disabled = true;
    btn.textContent = '불러오는 중...';
    try {
      let pulled = [];
      if (info.sid) {
        const qs = new URLSearchParams({ id: info.sid, limit: '10' });
        if (info.termId) qs.set('termId', String(info.termId));
        const d = await hubFetchJson(`/api/transcript?${qs}`);
        const msgs = Array.isArray(d?.messages) ? d.messages : [];
        for (const m of msgs.slice(-8)) {
          const txt = extractMsgText(m);
          if (!txt) continue;
          const role = m.role === 'user' ? 'user' : 'assistant';
          pulled.push({ role, text: txt.slice(0, 3000), meta: `세션 끌어옴 · ${info.label}`, at: Date.now() });
        }
      }
      if (!pulled.length && info.termId) {
        const tr = await hubFetchJson(`/api/term/read?id=${encodeURIComponent(info.termId)}&lines=60`);
        const screen = String(tr?.text || tr?.screen || '').trim();
        if (screen) {
          pulled.push({ role: 'user', text: screen.slice(-4000), meta: `터미널 화면 · ${info.label}`, at: Date.now() });
        }
      }
      if (!pulled.length) {
        appendChat('assistant', `선택한 세션(${info.label})에서 불러올 대화 내역이 없습니다.`);
      } else {
        chatHistory = [...chatHistory, ...pulled].slice(-40);
        saveJson(HIST_KEY, chatHistory);
        renderChat();
        for (const p of pulled) {
          pendingWidgetEvents.push(`[${p.meta || '세션 끌어옴'}]\n${String(p.text || '').slice(0, 2000)}`);
        }
        if (pendingWidgetEvents.length > 8) pendingWidgetEvents = pendingWidgetEvents.slice(-8);
      }
      advOpen = false;
      $('ocAdv').hidden = true;
      $('ocPanel').classList.remove('adv-open');
      $('ocAdvToggle').setAttribute('aria-expanded', 'false');
      $('ocAdvToggle').textContent = '⚙ 고급';
      positionPanel();
    } catch (err) {
      appendChat('assistant', `세션 불러오기 실패: ${err.message}`);
    } finally {
      btn.disabled = false;
      btn.textContent = '끌어오기';
    }
  }

  function getHubToken() {
    if (typeof TOKEN !== 'undefined' && TOKEN) return TOKEN;
    if (window.TOKEN) return window.TOKEN;
    const s = getHubState();
    if (s?.webApps?.token) return s.webApps.token;
    try {
      const q = new URLSearchParams(location.search).get('t');
      if (q) return q;
    } catch {}
    return '';
  }

  async function hubFetchJson(path, opts = {}) {
    if (typeof window.api === 'function') {
      const apiOpts = { requireOk: true, ...opts };
      if (typeof apiOpts.body === 'string') {
        try { apiOpts.body = JSON.parse(apiOpts.body); } catch {}
      }
      return await window.api(path, apiOpts);
    }
    const tok = getHubToken();
    const sep = path.includes('?') ? '&' : '?';
    const url = tok ? `${path}${sep}t=${encodeURIComponent(tok)}` : path;
    const fetchOpts = { ...opts };
    if (fetchOpts.body && typeof fetchOpts.body === 'object' && !(fetchOpts.body instanceof FormData) && !(fetchOpts.body instanceof Blob) && !(fetchOpts.body instanceof File)) {
      fetchOpts.headers = { 'content-type': 'application/json', ...(fetchOpts.headers || {}) };
      fetchOpts.body = JSON.stringify(fetchOpts.body);
    }
    const res = await fetch(url, fetchOpts);
    const result = await res.json().catch(() => null);
    if (!res.ok || result?.ok === false) throw new Error(result?.error || `HTTP ${res.status}`);
    return result;
  }

  async function resolveBase() {
    try {
      const d = await hubFetchJson('/api/apps');
      const app = (d.apps || []).find((a) => a.id === 'openclaw');
      appInstalled = Boolean(app);
      if (app?.env?.OPENCLAW_CONTROL_PORT) {
        controlBase = `http://127.0.0.1:${Number(app.env.OPENCLAW_CONTROL_PORT) || DEFAULT_PORT}`;
      }
      const tok = getHubToken();
      if (app && tok) controlBase = `/app-openclaw/${encodeURIComponent(tok)}`;
    } catch {}
  }

  let lastGatewayUp = false;
  let bootTimer = null;

  async function refreshWidget() {
    if (isRunning) return;
    await resolveBase();
    const dot = $('ocDot');
    const meta = $('ocMeta');
    renderPullSessions();
    if (!appInstalled) {
      dot.className = 'oc-dot';
      meta.hidden = false;
      meta.textContent = 'OpenClaw 앱이 등록되지 않았습니다.';
      return;
    }
    try {
      const res = await fetch(`${controlBase}/api/status`, { signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error();
      const d = await res.json();
      statusFailCount = 0;
      const gwUp = Boolean(d.env?.gatewayHealthy);
      const gwBooting = !gwUp && Boolean(d.process?.alive);
      const anyEngine = Boolean(d.env?.engines?.claude?.found || d.env?.engines?.agy?.found || d.env?.engines?.codex?.found || d.env?.openclaw?.found || d.env?.execMode === 'docker');
      const prevGwUp = lastGatewayUp;
      lastGatewayUp = gwUp;
      dot.className = `oc-dot ${gwUp ? 'on' : gwBooting ? 'busy' : ''}`;
      $('ocFab').title = `OpenClaw (${gwUp ? 'Gateway 실행 중' : gwBooting ? '초기화 중' : 'Gateway 꺼짐 · GW 시작 필요'} · 드래그하여 이동)`;
      const gwPill = $('ocGwStatePill');
      if (gwPill) {
        gwPill.className = `oc-status-pill ${gwUp ? 'is-ok' : gwBooting ? 'is-busy' : 'is-err'}`;
        gwPill.textContent = gwUp ? `GW 정상 (:${d.env?.gatewayPort || 18790})` : gwBooting ? 'GW 초기화 중' : 'GW 꺼짐';
      }
      if (!prevGwUp && gwUp && open) {
        appendChat('assistant', `✓ OpenClaw Gateway가 정상 연결되었습니다 (:${d.env?.gatewayPort || 18790}). 이제 브라우저 제어 및 캡처 기능을 사용할 수 있습니다.`, 'Gateway 상태');
      }
      if (gwBooting) {
        meta.hidden = false;
        meta.textContent = 'Gateway 초기화 중... (약 45초 소요)';
      } else {
        meta.hidden = true;
      }
      $('ocCtrlStart').hidden = true;
      const gwBtn = $('ocGwToggle');
      gwBtn.hidden = false;
      gwBtn.textContent = gwUp ? '중지' : gwBooting ? '초기화 중...' : 'GW 시작';
      gwBtn.disabled = gwBooting || (!gwUp && !d.env?.readyToStart);
      if (gwBooting && open) {
        clearTimeout(bootTimer);
        bootTimer = setTimeout(refreshWidget, 2500);
      }
      if (d.env?.accounts) {
        cachedAccounts = d.env.accounts;
        renderAccounts();
      }
      $('ocRun').disabled = !anyEngine;
    } catch {
      statusFailCount += 1;
      if (statusFailCount < 2) return;
      dot.className = 'oc-dot';
      meta.hidden = false;
      meta.textContent = '컨트롤러 꺼짐';
      $('ocCtrlStart').hidden = false;
      $('ocGwToggle').hidden = true;
      $('ocRun').disabled = true;
    }
  }

  function toggle(force) {
    open = typeof force === 'boolean' ? force : !open;
    $('ocPanel').hidden = !open;
    $('ocBackdrop').hidden = !open;
    wrap.hidden = open;
    $('ocFab').setAttribute('aria-expanded', String(open));
    if (open) {
      positionPanel();
      refreshWidget();
    }
  }

  $('ocFab').addEventListener('click', (e) => { if (e.detail === 0) toggle(); });
  $('ocBackdrop').addEventListener('click', () => toggle(false));
  $('ocClose').addEventListener('click', () => toggle(false));
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) toggle(false); });

  $('ocAdvToggle').addEventListener('click', () => {
    advOpen = !advOpen;
    if (advOpen) {
      renderPullSessions();
      refreshSessionArtifacts();
      ensureCliOptions().then(() => renderModelsAndEfforts());
      refreshAssistantStatus();
    }
    $('ocAdv').hidden = !advOpen;
    $('ocPanel').classList.toggle('adv-open', advOpen);
    $('ocAdvToggle').setAttribute('aria-expanded', String(advOpen));
    $('ocAdvToggle').textContent = advOpen ? '← 채팅' : '⚙ 고급';
    positionPanel();
  });

  $('ocPullBtn').addEventListener('click', pullSelectedSession);

  $('ocAddHistBtn').addEventListener('click', () => {
    const memo = window.prompt('대화 내역에 추가할 컨텍스트/메모를 입력하세요:');
    if (memo && memo.trim()) appendChat('user', memo.trim(), '수동 추가됨');
  });

  $('ocClearChat').addEventListener('click', () => {
    chatHistory = [];
    saveJson(HIST_KEY, chatHistory);
    clearCliSession();
    renderChat();
  });

  $('ocCtrlStart').addEventListener('click', async () => {
    $('ocMeta').hidden = false;
    $('ocMeta').textContent = '컨트롤러 시작 중...';
    await hubFetchJson('/api/apps/openclaw/run', {
      method: 'POST',
      body: JSON.stringify({ actionId: 'start' }),
    }).catch(() => {});
    setTimeout(refreshWidget, 800);
  });

  $('ocGwToggle').addEventListener('click', async () => {
    const action = lastGatewayUp ? 'stop' : 'start';
    const btn = $('ocGwToggle');
    btn.disabled = true;
    btn.textContent = action === 'start' ? '시작 중...' : '중지 중...';
    await fetch(`${controlBase}/api/openclaw/${action}`, { method: 'POST' }).catch(() => {});
    setTimeout(refreshWidget, 1000);
    setTimeout(refreshWidget, 3500);
  });

  function appendApprovalCard(payload, reason) {
    const box = $('ocChat');
    const card = document.createElement('div');
    card.className = 'oc-approval';
    const msg = document.createElement('div');
    msg.textContent = reason || '고위험 작업 확인이 필요합니다.';
    const row = document.createElement('div');
    row.className = 'oc-row';
    const approveBtn = document.createElement('button');
    approveBtn.type = 'button';
    approveBtn.className = 'oc-btn oc-btn-primary';
    approveBtn.textContent = '승인 후 실행';
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'oc-btn';
    cancelBtn.textContent = '취소';
    approveBtn.addEventListener('click', () => {
      card.remove();
      executeRunPayload({ ...payload, confirmed: true });
    });
    cancelBtn.addEventListener('click', () => {
      card.remove();
      appendChat('assistant', '고위험 작업 실행을 취소했습니다.');
    });
    row.append(approveBtn, cancelBtn);
    card.append(msg, row);
    box.appendChild(card);
    box.scrollTop = box.scrollHeight;
  }

  function setRunStatus(state, text) {
    const pill = $('ocRunStatePill');
    if (!pill) return;
    pill.className = `oc-status-pill${state ? ` is-${state}` : ''}`;
    pill.textContent = text || '대기';
  }

  function runOutput(output) {
    const text = typeof output === 'string' ? output.trim() : '';
    let envelope;
    if (text.startsWith('{')) {
      try { envelope = JSON.parse(text); } catch {}
    }
    if (envelope && 'response' in envelope && ('conversation_id' in envelope || 'denied_actions' in envelope)) {
      const reply = typeof envelope.response === 'string' ? envelope.response.trim() : '';
      if (reply && /^(?:error|fail(?:ed|ure))$/i.test(envelope.status)) throw new Error(reply);
      if (reply) return reply;
      if (Array.isArray(envelope.denied_actions) && envelope.denied_actions.length) {
        const tools = [...new Set(envelope.denied_actions.map(action => action?.display_name || action?.action)
          .filter(name => typeof name === 'string' && /^[\w .-]{1,40}$/.test(name)))];
        const reason = 'CLI가 도구 실행을 거부해 요청을 완료하지 못했습니다.';
        throw new Error(tools.length ? `${reason} ${'차단된 도구'} · ${tools.join(', ')}` : reason);
      }
      throw new Error('CLI에서 응답 내용을 받지 못했습니다.');
    }
    if (!text) throw new Error('CLI에서 응답 내용을 받지 못했습니다.');
    return text;
  }

  async function executeRunPayload(payload) {
    if (isRunning) return;
    isRunning = true;
    $('ocRun').disabled = true;
    $('ocDot').className = 'oc-dot busy';
    $('ocMeta').hidden = false;

    const startedAt = Date.now();
    const ctrl = new AbortController();
    let abortedByUser = false;
    let timedOut = false;
    const timeoutId = setTimeout(() => {
      timedOut = true;
      ctrl.abort();
    }, 180_000);

    const chatBox = $('ocChat');
    const pendingEl = document.createElement('div');
    pendingEl.className = 'oc-msg assistant';
    const pendingText = document.createElement('div');
    pendingText.style.fontWeight = '600';
    const pendingSteps = document.createElement('div');
    pendingSteps.style.cssText = 'margin-top:5px;font-size:11px;opacity:0.85;display:flex;flex-direction:column;gap:2px;';
    const pendingRow = document.createElement('div');
    pendingRow.className = 'oc-row';
    pendingRow.style.marginTop = '6px';
    const abortBtn = document.createElement('button');
    abortBtn.type = 'button';
    abortBtn.className = 'oc-btn';
    abortBtn.textContent = '⏹ 중단';
    abortBtn.addEventListener('click', () => {
      abortedByUser = true;
      ctrl.abort();
    });
    pendingRow.appendChild(abortBtn);
    pendingEl.append(pendingText, pendingSteps, pendingRow);
    chatBox.appendChild(pendingEl);
    chatBox.scrollTop = chatBox.scrollHeight;

    let lastStep = '';
    const pushProgressStep = (stepText) => {
      const s = String(stepText || '').trim();
      if (!s || s === lastStep) return;
      lastStep = s;
      const sec = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
      const row = document.createElement('div');
      row.textContent = `[${sec}s] ${s}`;
      pendingSteps.appendChild(row);
      while (pendingSteps.children.length > 8) pendingSteps.firstChild.remove();
      chatBox.scrollTop = chatBox.scrollHeight;
    };

    const tick = () => {
      const sec = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
      setRunStatus('busy', `⏳ 응답 중 (${sec}s)`);
      $('ocMeta').textContent = `응답 생성 중 (${$('ocActivePill').textContent} · ${sec}s 경과)...`;
      pendingText.textContent = `⏳ 작업 진행 중... (${sec}s 경과)`;
    };
    tick();
    const timer = setInterval(tick, 1000);

    try {
      const res = await fetch(`${controlBase}/api/openclaw/run`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...payload, stream: true }),
        signal: ctrl.signal,
      });
      const ct = String(res.headers.get('content-type') || '').toLowerCase();
      let out = null;
      if (ct.includes('ndjson') && res.body) {
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let buf = '';
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          const lines = buf.split(/\r?\n/);
          buf = lines.pop() || '';
          for (const line of lines) {
            const t = line.trim();
            if (!t) continue;
            try {
              const ev = JSON.parse(t);
              if (ev.type === 'progress' && ev.step) pushProgressStep(ev.step);
              else if (ev.type === 'result') out = ev;
              else if (ev.type === 'error') throw new Error(ev.error || '실행 실패');
            } catch (parseErr) {
              if (parseErr instanceof SyntaxError) continue;
              throw parseErr;
            }
          }
        }
        if (buf.trim()) {
          try {
            const ev = JSON.parse(buf.trim());
            if (ev.type === 'result') out = ev;
            else if (ev.type === 'error') throw new Error(ev.error || '실행 실패');
          } catch {}
        }
        if (!out) throw new Error('실행 결과를 수신하지 못했습니다.');
      } else {
        out = await res.json().catch(() => ({}));
      }
      if (res.status === 409 && out.approvalRequired) {
        pendingEl.remove();
        setRunStatus('busy', '승인 대기');
        appendApprovalCard(payload, out.error);
        return;
      }
      if (!res.ok || out.ok === false) throw new Error(out.error || `실행 실패 (HTTP ${res.status})`);
      const output = runOutput(out.output);
      const sec = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
      pendingEl.remove();
      if (out.cliSessionId && out.engineUsed) {
        cliSession = { engine: out.engineUsed, sessionId: out.cliSessionId };
        saveJson(CLI_SESS_KEY, cliSession);
      }
      setRunStatus('ok', `✓ 완료 (${sec}s)`);
      const parts = [`${sec}s`];
      if (out.resumed) parts.push('세션 이어짐');
      if (out.engineUsed) parts.push(out.accountUsed && out.accountUsed !== 'default' ? `${out.engineUsed} (${out.accountUsed})` : out.engineUsed);
      if (out.artifactRegistered) parts.push(`아티팩트 등록됨 (${out.outputName})`);
      else if (out.outputName) parts.push(`저장됨 (${out.outputName})`);
      const imgs = Array.isArray(out.images)
        ? out.images.map((u) => (/^https?:\/\//i.test(u) ? u : `${controlBase}${u}`))
        : [];
      appendChat('assistant', output, parts.join(' · '), false, imgs);
    } catch (err) {
      pendingEl.remove();
      const sec = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
      if (abortedByUser) {
        setRunStatus('err', `⏹ 중단됨 (${sec}s)`);
        appendChat('assistant', `⏹ 요청을 중단했습니다. (${sec}s 경과)`);
      } else if (timedOut) {
        setRunStatus('err', '⚠ 시간 초과');
        appendChat('assistant', `⚠ 응답 시간이 초과되었습니다 (${sec}s). OpenClaw 컨트롤러 로그를 확인해 주세요.`);
      } else {
        setRunStatus('err', '⚠ 실패');
        appendChat('assistant', `⚠ ${'요청 실패'} · ${err.message}`);
      }
    } finally {
      clearInterval(timer);
      clearTimeout(timeoutId);
      isRunning = false;
      $('ocRun').disabled = false;
      refreshWidget();
    }
  }

  let assistantMemoryCache = null;
  let assistantMemoryContext = '';

  function switchToChatView() {
    if (!advOpen) return;
    advOpen = false;
    $('ocAdv').hidden = true;
    $('ocPanel').classList.remove('adv-open');
    $('ocAdvToggle').setAttribute('aria-expanded', 'false');
    $('ocAdvToggle').textContent = '⚙ 고급';
    positionPanel();
  }

  async function refreshAssistantStatus() {
    try {
      const [st, memRes] = await Promise.all([
        hubFetchJson('/api/assistant/status').catch(() => null),
        hubFetchJson('/api/assistant/memory').catch(() => null),
      ]);
      if (memRes?.memory) {
        assistantMemoryCache = memRes.memory;
        assistantMemoryContext = memRes.context || '';
        if ($('ocMemName') && document.activeElement !== $('ocMemName')) $('ocMemName').value = memRes.memory.profile?.name || '';
        if ($('ocMemCity') && document.activeElement !== $('ocMemCity')) $('ocMemCity').value = memRes.memory.profile?.city || '서울';
      }
      if (st?.gmail) {
        const g = st.gmail;
        if ($('ocGmailStatus')) $('ocGmailStatus').textContent = g.connected ? `Gmail: ${g.email || '연결됨'}` : 'Gmail: 미연결';
        if ($('ocGmailBtn')) $('ocGmailBtn').textContent = g.connected ? '해제' : '연결';
        if ($('ocGmailReadBtn')) $('ocGmailReadBtn').hidden = !g.connected;
      }
      if (st?.naverMail) {
        const n = st.naverMail;
        if ($('ocNaverStatus')) $('ocNaverStatus').textContent = n.authFailed ? '네이버: 인증 실패' : n.connected ? `네이버: ${n.email || '연결됨'}` : '네이버: 미연결';
        if ($('ocNaverBtn')) $('ocNaverBtn').textContent = n.authFailed ? '다시 연결' : n.connected ? '해제' : '연결';
        if ($('ocNaverReadBtn')) $('ocNaverReadBtn').hidden = !n.connected;
      }
    } catch {}
  }

  function appendMailApprovalCard({ channel, to, subject, body }) {
    switchToChatView();
    const box = $('ocChat');
    const card = document.createElement('div');
    card.className = 'oc-approval';
    const msg = document.createElement('div');
    const chLabel = channel === 'naver' ? '네이버 메일' : 'Gmail';
    msg.textContent = `[메일 발송 승인 필요 · ${chLabel}]\n받는사람: ${to}\n제목: ${subject}\n내용: ${String(body || '').slice(0, 180)}`;
    const row = document.createElement('div');
    row.className = 'oc-row';
    const approveBtn = document.createElement('button');
    approveBtn.type = 'button';
    approveBtn.className = 'oc-btn oc-btn-primary';
    approveBtn.textContent = '승인 후 발송';
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'oc-btn';
    cancelBtn.textContent = '취소';
    approveBtn.addEventListener('click', async () => {
      approveBtn.disabled = true;
      approveBtn.textContent = '발송 중...';
      try {
        const ep = channel === 'naver' ? '/api/naver-mail/send' : '/api/gmail/send';
        await hubFetchJson(ep, { method: 'POST', body: { to, subject, body } });
        card.remove();
        appendChat('assistant', `메일을 발송했습니다. (${chLabel} → ${to})`, subject, true);
      } catch (e) {
        card.remove();
        appendChat('assistant', `메일 발송 실패: ${e.message}`);
      }
    });
    cancelBtn.addEventListener('click', () => {
      card.remove();
      appendChat('assistant', '메일 발송을 취소했습니다.');
    });
    row.append(approveBtn, cancelBtn);
    card.append(msg, row);
    box.appendChild(card);
    box.scrollTop = box.scrollHeight;
  }

  $('ocBriefBtn')?.addEventListener('click', async () => {
    switchToChatView();
    const btn = $('ocBriefBtn');
    btn.disabled = true;
    btn.textContent = '요약 중...';
    try {
      const b = await hubFetchJson('/api/assistant/briefing');
      appendChat('assistant', b?.summaryText || '브리핑 정보를 불러오지 못했습니다.', `오늘 브리핑 · ${b?.date || ''}`, true);
    } catch (e) {
      appendChat('assistant', `브리핑 조회 실패: ${e.message}`);
    } finally {
      btn.disabled = false;
      btn.textContent = '☀ 브리핑';
    }
  });

  $('ocMemSaveBtn')?.addEventListener('click', async () => {
    const name = $('ocMemName')?.value?.trim() || '';
    const city = $('ocMemCity')?.value?.trim() || '서울';
    const note = $('ocMemNote')?.value?.trim() || '';
    const notes = [...(assistantMemoryCache?.notes || [])];
    if (note) notes.push(note);
    try {
      const r = await hubFetchJson('/api/assistant/memory', {
        method: 'POST',
        body: { profile: { name, city }, notes },
      });
      assistantMemoryCache = r.memory;
      assistantMemoryContext = r.context || '';
      if ($('ocMemNote')) $('ocMemNote').value = '';
      appendChat('assistant', '비서 메모리를 저장했습니다.', note ? `메모 추가: ${note}` : `${city}`);
    } catch (e) {
      window.alert(e.message || '메모리 저장 실패');
    }
  });

  $('ocGmailBtn')?.addEventListener('click', async () => {
    const isConnected = $('ocGmailBtn')?.textContent === '해제';
    try {
      if (isConnected) {
        await hubFetchJson('/api/gmail/disconnect', { method: 'POST' });
        await refreshAssistantStatus();
      } else {
        const r = await hubFetchJson('/api/gmail/auth/start', { method: 'POST' });
        if (r?.url) window.open(r.url, '_blank', 'noopener,width=560,height=680');
      }
    } catch (e) {
      window.alert(e.message || 'Gmail 연결 실패');
    }
  });

  $('ocGmailReadBtn')?.addEventListener('click', async () => {
    switchToChatView();
    try {
      const r = await hubFetchJson('/api/gmail/messages?limit=8');
      const items = r?.items || [];
      const txt = items.length
        ? items.map((m) => `• ${m.unread ? '[안읽음] ' : ''}${m.subject}\n  보낸사람: ${m.from}\n  ${m.snippet}`).join('\n\n')
        : '최근 Gmail 메시지가 없습니다.';
      appendChat('assistant', txt, `Gmail ${items.length}건`, true);
    } catch (e) {
      appendChat('assistant', `Gmail 조회 실패: ${e.message}`, 'Gmail 오류', true);
    }
  });

  $('ocNaverBtn')?.addEventListener('click', async () => {
    const isConnected = $('ocNaverBtn')?.textContent === '해제';
    try {
      if (isConnected) {
        await hubFetchJson('/api/naver-mail/disconnect', { method: 'POST' });
        await refreshAssistantStatus();
      } else {
        const email = window.prompt('네이버 메일 주소를 입력하세요 (예: user@naver.com):');
        if (!email) return;
        const appPassword = window.prompt('네이버 앱 비밀번호를 입력하세요 (대화/메모리에 저장되지 않고 secrets 파일에만 보관됩니다):');
        if (!appPassword) return;
        await hubFetchJson('/api/naver-mail/config', { method: 'POST', body: { email, appPassword } });
        await refreshAssistantStatus();
      }
    } catch (e) {
      window.alert(e.message || '네이버 메일 설정 실패');
    }
  });

  let naverReadPending = false;
  async function readNaverMail() {
    if (naverReadPending || isRunning) return;
    naverReadPending = true;
    switchToChatView();
    setRunStatus('busy', '네이버 메일 읽는 중…');
    try {
      const r = await hubFetchJson('/api/naver-mail/messages?limit=8');
      const items = r?.items || [];
      const txt = items.length
        ? items.map((m) => `• ${m.unread ? '[안읽음] ' : ''}${m.subject}\n  보낸사람: ${m.from} (${m.date})`).join('\n\n')
        : '최근 네이버 메일이 없습니다.';
      setRunStatus('ok', '네이버 메일 조회 완료');
      appendChat('assistant', txt, `네이버 메일 ${items.length}건`);
    } catch (e) {
      setRunStatus('err', '네이버 메일 조회 실패');
      appendChat('assistant', `네이버 메일 조회 실패: ${e.message}`, '네이버 메일 오류');
    } finally {
      naverReadPending = false;
      void refreshAssistantStatus();
    }
  }
  $('ocNaverReadBtn')?.addEventListener('click', readNaverMail);

  function isNaverReadPrompt(prompt) {
    return /^(?:최근\s*)?네이버\s*메일(?:을)?\s*(?:좀\s*)?(?:읽어\s*(?:봐|줘|주세요)|보여\s*(?:줘|주세요)|확인해\s*(?:봐|줘|주세요))(?:요)?[.!?…]*$/u.test(prompt);
  }

  $('ocComposeMailBtn')?.addEventListener('click', () => {
    const chInput = window.prompt('발송 채널을 입력하세요 (gmail 또는 naver):', 'gmail');
    if (!chInput) return;
    const channel = chInput.trim().toLowerCase().startsWith('n') ? 'naver' : 'gmail';
    const to = window.prompt('받는 사람 이메일 주소:');
    if (!to) return;
    const subject = window.prompt('메일 제목:', '(제목 없음)') ?? '';
    const body = window.prompt('메일 본문:') ?? '';
    appendMailApprovalCard({ channel, to: to.trim(), subject: subject.trim(), body });
  });

  $('ocMakeDocBtn')?.addEventListener('click', async () => {
    const title = window.prompt('문서 제목을 입력하세요:', '비서_요약');
    if (!title) return;
    const format = window.prompt('형식을 입력하세요 (md, html, csv, txt):', 'md') || 'md';
    const lastAssist = [...chatHistory].reverse().find((m) => m.role === 'assistant')?.text || '';
    const content = window.prompt('문서 내용을 입력하세요 (비워두면 최근 비서 응답 사용):', '') || lastAssist;
    try {
      const doc = await hubFetchJson('/api/assistant/document', {
        method: 'POST',
        body: { title, format, content },
      });
      if (doc?.path && !attachedFiles.some((x) => x.path === doc.path)) {
        attachedFiles.push({ path: doc.path, name: doc.name });
        renderAttachedFiles();
      }
      switchToChatView();
      appendChat('assistant', `문서를 생성해 첨부했습니다: ${doc.name}\n경로: ${doc.path}`, '문서 생성', true);
    } catch (e) {
      window.alert(e.message || '문서 생성 실패');
    }
  });

  async function sendPrompt() {
    const prompt = $('ocPrompt').value.trim();
    if (naverReadPending) return;
    if (!isRunning && !attachedFiles.length && isNaverReadPrompt(prompt)) {
      $('ocPrompt').value = '';
      appendChat('user', prompt);
      await readNaverMail();
      return;
    }
    if (!prompt || $('ocRun').disabled || isRunning) return;
    const files = attachedFiles.map((f) => f.path);
    const historyToSend = $('ocSendHistory').checked
      ? chatHistory.filter((m) => !String(m.text || '').startsWith('오류:')).slice(-10)
      : [];

    saveAdv();
    $('ocPrompt').value = '';
    appendChat('user', prompt, files.length ? `첨부 ${files.length}건` : '');
    const selectedEngine = $('ocEngine').value || 'auto';
    const canResumeCli = Boolean(
      cliSession?.sessionId &&
      cliSession?.engine &&
      (selectedEngine === 'auto' || selectedEngine === cliSession.engine)
    );
    const widgetSyncBlock = pendingWidgetEvents.length
      ? `[위젯에서 방금 실행/조회된 내역]\n${pendingWidgetEvents.join('\n\n')}`
      : '';
    pendingWidgetEvents = [];
    await executeRunPayload({
      prompt,
      widgetContext: widgetSyncBlock,
      memoryContext: canResumeCli ? '' : assistantMemoryContext,
      engine: selectedEngine,
      effort: $('ocEffort').value || '',
      model: $('ocModel').value || '',
      accountId: $('ocAccount').value || 'auto',
      cliSessionId: canResumeCli ? cliSession.sessionId : '',
      cliSessionEngine: canResumeCli ? cliSession.engine : '',
      files,
      history: canResumeCli ? [] : historyToSend,
    });
  }

  $('ocRun').addEventListener('click', sendPrompt);
  $('ocPrompt').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      sendPrompt();
    }
  });

  refreshWidget();
  setInterval(() => {
    if (open || !lastGatewayUp) refreshWidget();
  }, 30000);
})();
