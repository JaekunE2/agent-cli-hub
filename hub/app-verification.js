'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const { localAccess } = require('./schedule-api-input');
const { readVerificationBody } = require('./verification-runs');

async function appRoot(hub, appId) {
  const app = hub.appsMod().loadStore().apps.find(a => a.id === appId);
  if (!app) throw Object.assign(Error('앱을 찾을 수 없습니다.'), { status: 404 });
  const root = app.cwd && path.isAbsolute(app.cwd) && await fs.realpath(app.cwd).catch(() => null);
  if (!root || !(await fs.stat(root)).isDirectory()) {
    throw Object.assign(Error('앱 설정에서 로컬 작업 폴더를 확인하세요.'), { status: 409 });
  }
  return root;
}

async function handle(hub, appId, req, res, send) {
  const execute = req.method === 'POST';
  if (execute && !localAccess(req)) {
    send(res, 403, { error: '테스트 실행은 Hub가 설치된 PC에서 시작하세요.' });
    return true;
  }
  try {
    const input = execute && await readVerificationBody(req, 4096);
    const cwd = await appRoot(hub, appId);
    if (execute) {
      const previous = input.previousId && hub.verificationRuns.forApp(appId, cwd).find(row => row.id === input.previousId);
      const { workspace, ...run } = await hub.verifyProjectBehavior(undefined, undefined, cwd, input,
        { appId, ...(previous?.scheduleRunId && { scheduleRunId: previous.scheduleRunId }) });
      send(res, 200, { run });
    } else {
      const runs = hub.verificationRuns.forApp(appId, cwd).map(({ workspace, ...run }) => run);
      send(res, 200, { runs });
    }
  } catch (error) {
    if (!error.status) throw error;
    send(res, error.status, { error: error.message });
  }
  return true;
}

module.exports = { appRoot, handle };
