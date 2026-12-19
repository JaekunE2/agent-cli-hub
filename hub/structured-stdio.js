'use strict';

const { spawn } = require('node:child_process');
const readline = require('node:readline');

function openStdio({ cmd, args, env, cwd, ownedWorker = false }, message) {
  const child = spawn(cmd, args, { env, cwd, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
  const lines = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
  const pending = new Map();
  let id = 0, closed = false;
  let rejectClosed;
  const disconnected = new Promise((_, reject) => { rejectClosed = reject; });
  disconnected.catch(() => {});
  const fail = (error) => {
    if (closed) return;
    closed = true;
    rejectClosed(error);
    for (const { reject } of pending.values()) reject(error);
    pending.clear();
    child.stdin.end();
    lines.close();
    child.stdout.resume();
    if (ownedWorker && child.pid) {
      // This is the exact standalone process started by spawn above.
      setTimeout(() => {
        if (child.exitCode === null && child.signalCode === null) child.kill();
      }, 1500).unref?.();
    }
  };
  const write = value => {
    if (closed) throw new Error('에이전트 연결이 종료됐습니다.');
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...value }) + '\n');
  };
  child.stderr.resume();
  child.on('error', () => fail(new Error('에이전트를 실행하지 못했습니다. CLI 설치와 설정을 확인하세요.')));
  child.on('close', () => fail(new Error('에이전트 연결이 종료됐습니다.')));
  child.stdin.on('error', () => fail(new Error('에이전트 입력 연결이 종료됐습니다.')));
  lines.on('line', line => {
    let data;
    try { data = JSON.parse(line); } catch { return; }
    if (!data || typeof data !== 'object') return;
    if (data.method) {
      Promise.resolve().then(() => message(data, write)).catch(() => {
        if (data.id != null && !closed) write({ id: data.id, error: { code: -32603, message: 'Request unavailable' } });
      });
      return;
    }
    const request = pending.get(data.id);
    if (!request) return;
    pending.delete(data.id);
    if (!data.error) return request.resolve(data.result);
    const auth = /not (?:logged in|authenticated)|unauthenticated|login required|please (?:log|sign) in|authentication required/i
      .test(String(data.error.message || ''));
    request.reject(new Error(auth ? 'CLI 로그인 또는 API 키를 확인하세요.'
      : `에이전트 요청 실패 (${request.method}, ${Number(data.error.code) || '오류'}).`));
  });
  return {
    disconnected,
    notify: (method, params) => write({ method, params }),
    request(method, params, timeout = 30_000) {
      const requestId = ++id;
      let timer;
      return new Promise((resolve, reject) => {
        pending.set(requestId, { resolve, reject, method });
        timer = setTimeout(() => reject(new Error(`에이전트가 응답하지 않았습니다 (${method}).`)), timeout);
        timer.unref?.();
        write({ id: requestId, method, params });
      }).finally(() => { clearTimeout(timer); pending.delete(requestId); });
    },
    close: () => fail(new Error('Hub가 에이전트 연결을 닫았습니다.')),
  };
}

module.exports = { openStdio };
