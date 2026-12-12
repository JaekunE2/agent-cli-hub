'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { createScheduleRoutes } = require('../routes-schedules');

module.exports = function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-output-'));
  const cwd = path.join(root, 'app');
  const dir = path.join(cwd, 'views');
  fs.mkdirSync(dir, { recursive: true });
  const dataFile = path.join(root, 'apps.json');
  const runsFile = path.join(root, 'runs.json');
  const file = path.join(dir, 'report.html');
  const target = { appId: 'demo', actionId: 'report' };
  const app = { id: target.appId, cwd, createdAt: new Date().toISOString(), outputs: { viewDir: 'views' },
    actions: [{ id: target.actionId, kind: 'local', model: 'fake', serverId: 'fake', prompt: 'test', timeoutSec: 60 }] };
  const save = (...apps) => fs.writeFileSync(dataFile, JSON.stringify({ apps }));
  save(app);
  let execute;
  const mod = require('../apps')({ dataFile, runsFile, runLocalAction: () => execute(file) });
  t.after(() => { mod.stop(); fs.rmSync(root, { recursive: true, force: true }); });
  const runs = [];
  const engine = { snapshot: () => ({ runs, schedules: [{ id: 'job', target, state: 'active' }] }) };
  const route = createScheduleRoutes(() => engine, { cli: [] }, (_, e) => { throw e; }, mod.scheduleOutputs);
  async function run(fn) {
    execute = fn;
    const id = randomUUID();
    await mod.appScheduleRunner.start({ runId: id, target, timeoutSec: 60 });
    await new Promise(resolve => setImmediate(resolve));
    const { result } = mod.appScheduleRunner.recover(id, target);
    runs.unshift({ ...result, scheduleId: 'job', id, status: result.outcome, createdAt: result.startedAt, targetSnapshot: target });
    return runs[0];
  }
  async function get(suffix, local = true, auth = true) {
    const url = new URL('/api/schedules' + suffix, 'http://localhost');
    const req = { method: 'GET', headers: { host: local ? 'localhost:7777' : 'remote' },
      socket: { remoteAddress: '127.0.0.1', localPort: 7777 } };
    const res = { setHeader() {}, writeHead(code, headers) { Object.assign(this, { code, headers }); },
      end(body) { this.body = body; } };
    await route(url.pathname, url, req, res, (_, code, body) => Object.assign(res, { code, body }), () => auth);
    return res;
  }
  return { app, save, root, dir, file, mod, get, run, runsFile };
};
