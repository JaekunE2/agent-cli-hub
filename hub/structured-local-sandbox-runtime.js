'use strict';

const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');
const { sandboxExecutable } = require('./structured-local-sandbox');

const run = promisify(execFile);
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function parseSandboxList(stdout) {
  const data = JSON.parse(stdout.replace(/^\uFEFF/, ''));
  const sessions = data?.WindowsSandboxEnvironments;
  if (!Array.isArray(sessions) || sessions.some(session => !uuid.test(session?.Id))) {
    throw new Error('Windows Sandbox 실행 목록을 확인할 수 없습니다.');
  }
  return new Set(sessions.filter(session => !/^stopped$/i.test(session.Status || '')).map(session => session.Id.toLowerCase()));
}

function windowsSandboxRuntime() {
  const executable = () => sandboxExecutable('wsb.exe');
  async function call(args, timeout = args[0] === 'start' ? 90_000 : 20_000) {
    const exe = executable();
    if (!exe) throw new Error('Hub PC에서 Windows Sandbox CLI를 감지하지 못했습니다.');
    try {
      const result = await run(exe, args, { timeout, maxBuffer: 128 * 1024, windowsHide: true });
      if (args[0] === 'exec' && result.stderr.trim()) throw new Error(result.stderr.trim().slice(0, 300));
      return result.stdout;
    } catch (error) {
      const detail = (error.stderr || error.stdout || '').trim().slice(0, 300);
      throw new Error('Windows Sandbox ' + args[0] + ' 실패' + (detail ? ' · ' + detail : ' · ' + (error.code || '상태를 새로고침하세요')));
    }
  }
  return {
    available: () => !!executable(),
    list: async () => parseSandboxList(await call(['list', '--raw'])),
    start: (id, xml) => call(['start', '--id', id, '--config', xml, '--raw']),
    stop: id => call(['stop', '--id', id, '--raw']),
    share: (id, host, guest) => call(['share', '--id', id, '--host-path', host, '--sandbox-path', guest, '--allow-write', '--raw']),
    async exec(id, command, timeout) {
      const stdout = await call(['exec', '--id', id, '--command', command, '--run-as', 'ExistingLogin', '--raw'], timeout);
      let result;
      try { result = JSON.parse(stdout.replace(/^\uFEFF/, '')); }
      catch { throw new Error('Sandbox 명령의 실행 결과를 확인할 수 없습니다.'); }
      if (result?.ExitCode !== 0) {
        throw new Error('Sandbox 내부 명령을 완료하지 못했습니다. Windows 창을 먼저 열고 다시 시도하세요.' +
          (Number.isInteger(result?.ExitCode) ? ' (종료 코드 ' + result.ExitCode + ')' : ''));
      }
    },
    connect(id) {
      return new Promise((resolve, reject) => {
        const exe = executable();
        if (!exe) return reject(new Error('Windows Sandbox CLI를 감지하지 못했습니다.'));
        const child = spawn(exe, ['connect', '--id', id], { detached: true, stdio: 'ignore' });
        let timer;
        const finish = error => {
          clearTimeout(timer);
          if (error) reject(error);
          else { child.unref(); resolve(); }
        };
        child.once('error', finish);
        child.once('exit', code => finish(code === 0 ? null : new Error('Windows Sandbox 창을 열지 못했습니다.')));
        child.once('spawn', () => { timer = setTimeout(finish, 1000); });
      });
    },
  };
}
module.exports = { windowsSandboxRuntime, parseSandboxList };
