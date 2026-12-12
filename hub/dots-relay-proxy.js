'use strict';

// Only proxy the installed relay's control endpoints. Never forward Hub credentials.
module.exports = async function relay(hub, route, method, body, fetcher = fetch) {
  const read = method === 'GET' && route === '/status';
  const configure = method === 'POST' && route === '/config';
  const thread = method === 'POST' && /^\/thread\/P\d{1,12}\/(toggle|reset)$/.test(route);
  if (!(read || configure || thread)) throw Error('릴레이 요청을 확인하세요.');
  const app = hub.appsMod().loadStore().apps.find(a => a.id === 'dots-relay');
  if (!app) throw Error('내 앱에서 Dots ↔ Pickle 릴레이를 등록하세요.');
  const port = Number(app.env?.DOTS_RELAY_PORT || app.settings?.find(s=>s.key==='DOTS_RELAY_PORT')?.default || 4789);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw Error('릴레이 포트를 확인하세요.');
  const call = async (path, data) => {
    const res = await fetcher('http://127.0.0.1:' + port + path, {
      signal:AbortSignal.timeout(2500), redirect:'error',
      ...(data && {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}),
    });
    if (!res.ok) throw Error('릴레이 응답 오류 HTTP ' + res.status);
    return res.json();
  };
  const health = await call('/health').catch(err => {
    if (err.cause?.code === 'ECONNREFUSED') return null;
    throw Error('릴레이 상태를 확인할 수 없습니다. 앱 포트와 로그를 확인하세요.');
  });
  if (!health && read) return { offline:true, port };
  if (health?.app !== 'dots-relay') throw Error('릴레이 앱이 응답하지 않습니다.');
  return call('/api'+route,read ? null : {
    ...(typeof body.paused === 'boolean' && {paused:body.paused}),
    ...(configure && Number.isInteger(body.maxTurns) && {maxTurns:body.maxTurns}),
  });
};
