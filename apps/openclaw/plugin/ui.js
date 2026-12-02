'use strict';

(() => {
  if (window.HubPlugins?.register) {
    window.HubPlugins.register({ id: 'openclaw' });
  }

  let controlUrl = '';
  let online = false;
  let busy = false;
  let mounted = false;

  const requestApi = (path, opts = {}) => {
    if (typeof window.api === 'function') return window.api(path, opts);
    const headers = { 'content-type': 'application/json' };
    if (window.TOKEN) headers['x-token'] = window.TOKEN;
    return fetch(path, {
      method: opts.method || 'GET',
      headers,
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    }).then((r) => r.json());
  };

  function mountWidget() {
    if (mounted || !document.body) return;
    mounted = true;

    const wrap = document.createElement('div');
    wrap.id = 'openclaw-widget';
    wrap.className = 'openclaw-widget';
    wrap.setAttribute('data-plugin', 'openclaw');
    wrap.innerHTML = `
      <div class="openclaw-panel" hidden>
        <div class="openclaw-hd">
          <span class="openclaw-dot"></span>
          <span class="openclaw-hd-title">OpenClaw 비서</span>
          <button type="button" class="openclaw-hd-btn" data-oc-open hidden>콘솔 열기</button>
          <button type="button" class="openclaw-hd-btn" data-oc-close aria-label="닫기">✕</button>
        </div>
        <div class="openclaw-log">
          <div class="openclaw-msg is-assistant">OpenClaw 비서에게 질문하거나 작업을 요청하세요.</div>
        </div>
        <form class="openclaw-form">
          <input type="text" class="openclaw-input" placeholder="비서에게 메시지 입력…">
          <button type="submit" class="openclaw-send">전송</button>
        </form>
      </div>
      <button type="button" class="openclaw-fab" aria-expanded="false">
        <span class="openclaw-dot"></span>
        <span>OpenClaw</span>
      </button>
    `;
    document.body.appendChild(wrap);

    const fab = wrap.querySelector('.openclaw-fab');
    const panel = wrap.querySelector('.openclaw-panel');
    const dots = [...wrap.querySelectorAll('.openclaw-dot')];
    const openBtn = wrap.querySelector('[data-oc-open]');
    const closeBtn = wrap.querySelector('[data-oc-close]');
    const log = wrap.querySelector('.openclaw-log');
    const form = wrap.querySelector('.openclaw-form');
    const input = wrap.querySelector('.openclaw-input');
    const sendBtn = wrap.querySelector('.openclaw-send');

    const appendMsg = (text, kind) => {
      const el = document.createElement('div');
      el.className = `openclaw-msg ${kind}`;
      el.textContent = text;
      log.appendChild(el);
      log.scrollTop = log.scrollHeight;
      return el;
    };

    const refreshStatus = async () => {
      try {
        const st = await requestApi('/api/plugins/openclaw/status');
        online = Boolean(st?.online);
        controlUrl = st?.controlUrl || '';
        for (const d of dots) d.classList.toggle('is-online', online);
        if (openBtn) openBtn.hidden = !controlUrl;
      } catch {
        online = false;
        for (const d of dots) d.classList.remove('is-online');
      }
    };

    fab.addEventListener('click', () => {
      const next = panel.hidden;
      panel.hidden = !next;
      fab.setAttribute('aria-expanded', String(next));
      if (next) {
        void refreshStatus();
        input.focus();
      }
    });

    closeBtn.addEventListener('click', () => {
      panel.hidden = true;
      fab.setAttribute('aria-expanded', 'false');
    });

    openBtn.addEventListener('click', () => {
      if (controlUrl) window.open(controlUrl, '_blank', 'noopener,noreferrer');
    });

    const submitPrompt = async (prompt, confirmed = false) => {
      if (busy || !prompt) return;
      busy = true;
      sendBtn.disabled = true;
      if (!confirmed) appendMsg(prompt, 'is-user');
      const pending = appendMsg('생각하는 중…', 'is-assistant');
      try {
        const res = await requestApi('/api/plugins/openclaw/ask', {
          method: 'POST',
          body: { prompt, confirmed },
        });
        if (res?.approvalRequired) {
          pending.textContent = res.error || '실행 전 확인이 필요합니다.';
          pending.classList.add('is-error');
          if (window.confirm(`${pending.textContent}\n계속 실행할까요?`)) {
            pending.remove();
            busy = false;
            sendBtn.disabled = false;
            return submitPrompt(prompt, true);
          }
          return;
        }
        if (res?.error) {
          pending.textContent = res.error;
          pending.classList.add('is-error');
          return;
        }
        pending.textContent = res?.reply || res?.output || res?.text || '작업을 완료했습니다.';
      } catch (err) {
        pending.textContent = err?.message || 'OpenClaw 요청 중 오류가 발생했습니다.';
        pending.classList.add('is-error');
      } finally {
        busy = false;
        sendBtn.disabled = false;
      }
    };

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const prompt = input.value.trim();
      if (!prompt) return;
      input.value = '';
      void submitPrompt(prompt);
    });

    void refreshStatus();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountWidget, { once: true });
  } else {
    mountWidget();
  }
})();
