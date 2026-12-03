'use strict';

module.exports = (api) => {
  const settings = api?.settings || {};
  const controlPort = (() => {
    const n = Number(settings.OPENCLAW_CONTROL_PORT || 4795);
    return Number.isInteger(n) && n >= 1024 && n <= 65535 ? n : 4795;
  })();
  const gatewayPort = (() => {
    const n = Number(settings.OPENCLAW_PORT || 18790);
    return Number.isInteger(n) && n >= 1024 && n <= 65535 ? n : 18790;
  })();
  const baseUrl = `http://127.0.0.1:${controlPort}`;

  async function proxyControl(pathname, { method = 'GET', payload = null, timeoutMs = 2500 } = {}) {
    const opts = {
      method,
      headers: { 'content-type': 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    };
    if (payload !== null) opts.body = JSON.stringify(payload);
    const res = await fetch(`${baseUrl}${pathname}`, opts);
    const text = await res.text();
    let data;
    try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
    return { status: res.status, ok: res.ok, data };
  }

  return {
    enabled: true,
    overview() {
      return {
        openclaw: {
          controlPort,
          gatewayPort,
          controlUrl: `${baseUrl}/`,
        },
      };
    },
    async handleApi(p, _url, req, res, body, send) {
      const sub = p.slice(api.routeBase.length) || '/';
      if ((sub === '/' || sub === '/status') && req.method === 'GET') {
        try {
          const r = await proxyControl('/api/status', { timeoutMs: 1500 });
          send(res, 200, {
            ok: true,
            online: r.ok,
            controlPort,
            gatewayPort,
            controlUrl: `${baseUrl}/`,
            ...(r.data && typeof r.data === 'object' ? r.data : {}),
          });
        } catch {
          send(res, 200, {
            ok: true,
            online: false,
            controlPort,
            gatewayPort,
            controlUrl: `${baseUrl}/`,
          });
        }
        return true;
      }

      if (sub === '/outputs' && req.method === 'GET') {
        try {
          const r = await proxyControl('/api/openclaw/outputs', { timeoutMs: 2500 });
          send(res, r.status, r.data);
        } catch {
          send(res, 503, { ok: false, error: 'OpenClaw 컨트롤 서버가 실행 중이 아닙니다.' });
        }
        return true;
      }

      if (sub === '/start' && req.method === 'POST') {
        try {
          const r = await proxyControl('/api/openclaw/start', { method: 'POST', payload: {}, timeoutMs: 10000 });
          send(res, r.status, r.data);
        } catch {
          send(res, 503, { ok: false, error: 'OpenClaw 컨트롤 서버가 실행 중이 아닙니다.' });
        }
        return true;
      }

      if (sub === '/stop' && req.method === 'POST') {
        try {
          const r = await proxyControl('/api/openclaw/stop', { method: 'POST', payload: {}, timeoutMs: 5000 });
          send(res, r.status, r.data);
        } catch {
          send(res, 503, { ok: false, error: 'OpenClaw 컨트롤 서버가 실행 중이 아닙니다.' });
        }
        return true;
      }

      if (sub === '/ask' && req.method === 'POST') {
        const input = await body(req);
        const prompt = String(input?.prompt || '').trim();
        if (!prompt) {
          send(res, 400, { ok: false, error: '질문이나 지시 내용을 입력하세요.' });
          return true;
        }
        try {
          const r = await proxyControl('/api/openclaw/run', {
            method: 'POST',
            payload: {
              prompt,
              sessionId: input?.sessionId || undefined,
              engine: input?.engine || undefined,
              confirmed: input?.confirmed === true,
              stream: false,
            },
            timeoutMs: 120000,
          });
          send(res, r.status, r.data);
        } catch (err) {
          send(res, 503, { ok: false, error: err?.name === 'TimeoutError' ? 'OpenClaw 응답 시간이 초과되었습니다.' : 'OpenClaw 컨트롤 서버가 실행 중이 아닙니다.' });
        }
        return true;
      }

      return false;
    },
  };
};
