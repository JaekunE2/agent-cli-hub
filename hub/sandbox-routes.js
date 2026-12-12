'use strict';

const { sandboxInfo, sandboxRebootPending } = require('./structured-local-sandbox');
const { createSandboxManager } = require('./structured-local-sandbox-manager');
const { localServers } = require('./local-llm-servers');
const { windowsSandboxRuntime } = require('./structured-local-sandbox-runtime');
const { createSandboxDesktop } = require('./sandbox-desktop-bridge');

module.exports = function createSandboxRoutes(hub, manager = createSandboxManager(hub.baseDir)) {
  const desktop = createSandboxDesktop(windowsSandboxRuntime());
  return async (pathname, url, req, res, body, send) => {
    if (pathname === '/api/sandbox/desktop') {
      res.setHeader('Cache-Control', 'no-store');
      if (req.method !== 'POST') send(res, 405, { error: '허용하지 않는 요청입니다.' });
      else {
        try {
          const request = await body(req);
          const result = await desktop.handle(request);
          if (request.action === 'frame' && request.binary === true) {
            if (result.jpeg) res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': result.jpeg.length });
            else res.writeHead(204);
            res.end(result.jpeg);
          } else send(res, 200, result);
        }
        catch (error) { send(res, 409, { error: error.message }); }
      }
      return true;
    }
    if (pathname !== '/api/sandbox' && pathname !== '/api/local-llm/sandbox') return false;
    const id = url.searchParams.get('id');
    const chat = id ? hub.structuredChat.load(id) : undefined;
    if (id && !chat) send(res, 404, { error: '연결된 대화를 찾을 수 없습니다.' });
    else {
      try {
        if (req.method === 'GET') {
          const info = sandboxInfo(chat, chat?.agent === 'local' ? localServers(hub).settings() : undefined);
          const [snapshot, rebootPending] = await Promise.all([manager.snapshot(), sandboxRebootPending()]);
          send(res, 200, { ...info, ...snapshot, rebootPending });
        } else if (req.method === 'POST') {
          send(res, 200, await manager.manage(await body(req), chat));
        } else send(res, 405, { error: '허용하지 않는 요청입니다.' });
      } catch (error) { send(res, 400, { error: error.message }); }
    }
    return true;
  };
};
