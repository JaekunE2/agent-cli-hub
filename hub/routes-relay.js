'use strict';

function createRelayRoutes({ hub, send, body, authed, local }) {
  async function handle(p, url, req, res) {
    if (!p.startsWith('/api/relay/')) return false;
    if (!authed(req, url)) { send(res, 401, { error: 'bad token' }); return true; }
    if (!hub?.chbookRelay) { send(res, 503, { ok: false, error: '릴레이 클라이언트가 준비되지 않았습니다.' }); return true; }

    try {
      if (p === '/api/relay/status' && req.method === 'GET') {
        const fallbackOnly = url.searchParams.get('view') === 'fallback';
        const status = await hub.chbookRelay.status({ fallbackOnly });
        send(res, 200, fallbackOnly ? status : { ...status, canManage: local(req) });
        return true;
      }
      if (!local(req)) {
        send(res, 403, { ok: false, error: '릴레이 설정 및 기기 관리는 허브 PC에서만 변경할 수 있습니다.' });
        return true;
      }
      if (p === '/api/relay/toggle' && req.method === 'POST') {
        const b = await body(req);
        send(res, 200, await hub.chbookRelay.toggle({ enabled: !!b?.enabled, relayUrl: b?.relayUrl }));
        return true;
      }
      if (p === '/api/relay/pair-code' && req.method === 'POST') {
        const b = await body(req);
        send(res, 200, await hub.chbookRelay.createPairCode({ label: b?.label, role: b?.role }));
        return true;
      }
      if (p === '/api/relay/devices' && req.method === 'DELETE') {
        const id = String(url.searchParams.get('id') || '').trim();
        if (!id) { send(res, 400, { ok: false, error: 'device id required' }); return true; }
        send(res, 200, await hub.chbookRelay.revokeDevice(id));
        return true;
      }
    } catch (err) {
      send(res, err.status || 400, { ok: false, error: err.message || String(err) });
      return true;
    }
    return false;
  }

  return { handle };
}

module.exports = { createRelayRoutes };
