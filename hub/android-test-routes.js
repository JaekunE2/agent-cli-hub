'use strict';

module.exports = function androidTestRoutes(device = require('./android-test-device').createAndroidTestDevice()) {
  return async (p, url, req, res, send) => {
    if (p !== '/api/test-device') return false;
    try {
      if (req.method === 'GET' && !url.searchParams.has('screen')) send(res, 200, { devices: await device.devices() });
      else if (req.method === 'GET') {
        const png = await device.use(req.headers['x-device-session'], 'frame');
        res.writeHead(200, { 'content-type': 'image/png', 'content-length': png.length, 'cache-control': 'no-store' });
        res.end(png);
      } else if (req.method === 'POST') {
        const input = await require('./verification-runs').readVerificationBody(req, 1024);
        if (input.action === 'open') send(res, 200, await device.open(input.id));
        else if (input.action === 'close') send(res, 200, { ok: device.close(input.token) });
        else if (input.action === 'input') send(res, 200, await device.use(input.token, 'input', input));
        else send(res, 400, { error: '지원하지 않는 기기 조작입니다.' });
      } else send(res, 405, { error: '허용하지 않는 요청입니다.' });
    } catch (error) { send(res, error.status || 409, { error: error.message }); }
    return true;
  };
};
