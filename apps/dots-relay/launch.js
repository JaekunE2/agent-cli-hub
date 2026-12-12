'use strict';
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { once } = require('node:events');
const { root, port } = require('./runtime');
const { version } = require('./app.json');

async function start() {
  const endpoint = `http://127.0.0.1:${port}/health`;
  const health = async () => {
    try {
      const response = await fetch(endpoint, { signal: AbortSignal.timeout(800) });
      return (await response.json().catch(() => null)) || {};
    } catch { return null; }
  };
  const ready = (app) => app?.app === 'dots-relay' && app.version === version;
  const current = await health();
  if (ready(current)) return;
  if (current) throw new Error(`포트 ${port}에서 다른 앱 또는 이전 버전이 실행 중입니다.`);
  fs.mkdirSync(root, { recursive: true });
  const log = fs.openSync(path.join(root, 'server.log'), 'a');
  const child = spawn(process.execPath, [path.join(__dirname, 'server.js')], {
    detached: true, windowsHide: true, stdio: ['ignore', log, log],
  });
  fs.closeSync(log);
  await once(child, 'spawn');
  for (let retry = 0; retry < 30; retry++) {
    if (ready(await health())) { child.unref(); return; }
    if (child.exitCode !== null) break;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  child.unref();
  throw new Error(`앱 시작 실패. 포트 ${port} 및 server.log를 확인하세요.`);
}

start().then(() => console.log('Dots ↔ Pickle 릴레이 앱이 준비되었습니다.')).catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
