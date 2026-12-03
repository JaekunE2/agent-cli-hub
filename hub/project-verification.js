'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { summarize } = require('./schedule-result');

const exec = promisify(execFile);
const reject = (message, status = 400) => { throw Object.assign(new Error(message), { status }); };

async function testFile(cwd, file) {
  if (typeof file !== 'string' || !file || file.length > 260 || path.isAbsolute(file) ||
    !/\.test\.[cm]?js$/i.test(file) || /[:\x00-\x1f]/.test(file)) reject('프로젝트 안의 .test.js, .test.cjs 또는 .test.mjs 파일을 지정하세요.');
  const root = await fs.realpath(cwd);
  const resolved = await fs.realpath(path.resolve(root, file)).catch(() => null);
  const relative = resolved && path.relative(root, resolved);
  if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)
    || !/\.test\.[cm]?js$/i.test(resolved) || !(await fs.stat(resolved)).isFile()) reject('프로젝트 내부 테스트 파일을 찾을 수 없습니다.');
  const digest = createHash('sha256').update(await fs.readFile(resolved)).digest('hex');
  return { root, resolved, relative, digest };
}

function createProjectVerification(store, checkTrust) {
  const running = new Set();
  return async function verify(project, task, cwd, input) {
    if (running.has(project)) reject('이 프로젝트의 검증이 이미 실행 중입니다.', 409);
    running.add(project);
    try {
      await checkTrust(cwd);
      const previous = input.previousId && store.forTask(project, task).find(run => run.id === input.previousId);
      if (input.previousId && !previous) reject('이전 검증을 찾을 수 없습니다.', 404);
      const behavior = previous?.criteria.behavior || String(input.behavior ?? '').trim();
      if (!behavior || behavior.length > 500) reject('확인할 사용자 동작을 입력하세요.');
      const { root, resolved, relative, digest } = await testFile(cwd, previous?.path || input.path);
      if (previous && (previous.version !== digest || previous.workspace !== root)) reject('테스트 파일이나 작업 폴더가 바뀌었습니다. 새 검증으로 실행하세요.', 409);
      const base = { kind: 'behavior', project, task, workspace: root, path: relative, version: digest, criteria: { behavior } };
      const started = store.add({ ...base, status: 'running', previousId: previous?.id });
      let status, output;
      try {
        const env = { ...process.env };
        delete env.NODE_TEST_CONTEXT;
        const result = await exec(process.execPath, ['--test', '--test-reporter=tap', '--', resolved],
          { cwd: root, env, windowsHide: true, timeout: 120000, maxBuffer: 256 * 1024 });
        const ranTest = [...result.stdout.matchAll(/^\s*ok \d+ - (.+)$/gm)].some(([, name]) =>
          !/\s+#\s*(?:SKIP|TODO)\b/i.test(name) && !/\.test\.[cm]?js\s*$/i.test(name));
        status = ranTest && /^# pass [1-9]\d*\s*$/m.test(result.stdout) ? 'pass' : 'unknown';
        output = result.stdout;
      } catch (error) {
        status = Number.isInteger(error.code) && !error.killed ? 'fail' : 'unknown';
        output = error.stdout || error.stderr || error.message;
      }
      const failedChecks = [...String(output).matchAll(/^\s*not ok \d+ - (.+)$/gm)].slice(0, 3)
        .map(([, name]) => summarize(name, [root]).slice(0, 160));
      return store.add({ ...base, status, previousId: started.id, evidence: { summary: summarize(output, [root]), failedChecks } });
    } finally { running.delete(project); }
  };
}

module.exports = { testFile, createProjectVerification };
