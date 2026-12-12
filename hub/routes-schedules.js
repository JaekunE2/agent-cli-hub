'use strict';

const { error, itemFor } = require('./schedule-fields');
const { scheduleInput, localAccess } = require('./schedule-api-input');
const { runView, scheduleView, newestFirst, historyPage, appOutputView } = require('./schedule-api-view');
const { intact } = require('./schedule-app-archive');
const { retention } = require('./schedule-app-storage');

const operations = {
  list: { GET: 'list', POST: 'create' },
  item: { GET: 'get', PATCH: 'update', DELETE: 'archive' },
  preview: { POST: 'preview' }, pause: { POST: 'pause' }, resume: { POST: 'resume' },
  run: { POST: 'runNow' }, 'confirm-ended': {POST:'confirmEnded'}, runs: { GET: 'history' },
};
const statusFor = new Map([
  ...['INVALID_JSON', 'INVALID_INPUT', 'INVALID_REVISION', 'INVALID_SCHEDULE', 'INVALID_TARGET',
    'INVALID_TRIGGER', 'INVALID_REQUEST_ID', 'INVALID_LIMIT', 'INVALID_CURSOR', 'CAPABILITY_UNSUPPORTED', 'ACCOUNT_UNAVAILABLE']
    .map(code => [code, 400]),
  ['UNAUTHORIZED', 401], ['LOCAL_REQUIRED', 403], ['SCHEDULE_MISSING', 404], ['TARGET_MISSING', 404],
  ['METHOD_NOT_ALLOWED', 405], ['SCHEDULE_CONFLICT', 409], ['SCHEDULE_LIMIT', 409],
  ['BODY_TOO_LARGE', 413], ['SCHEDULE_UNAVAILABLE', 503],
]);

function createScheduleRoutes(getEngine, capabilities, logError, scheduleOutputs = () => new Map()) {
  return async function handle(p, url, req, res, send, authed) {
    if (p !== '/api/schedules' && !p.startsWith('/api/schedules/')) return false;
    try {
      if (!authed(req, url)) throw error('UNAUTHORIZED', 'Authentication required');
      const local = localAccess(req);
      if (req.method !== 'GET' && !local) throw error('LOCAL_REQUIRED', 'Local access required');
      const output = /^\/api\/schedules\/([^/]+)\/runs\/([^/]+)\/result$/.exec(p);
      if (output) {
        if (!local) throw error('LOCAL_REQUIRED', 'Local access required');
        if (req.method !== 'GET') { res.setHeader('Allow', 'GET'); throw error('METHOD_NOT_ALLOWED', 'Method not allowed'); }
        const run = getEngine()?.snapshot().runs.find(r => r.scheduleId === output[1] && r.id === output[2]);
        const file = run && scheduleOutputs([run]).get(run.id);
        if (!file || (typeof run.appOutput?.archive === 'object' && !intact(file, run.appOutput))) {
          send(res, 404, { error: 'Scheduled result no longer available' });
          return true;
        }
        res.setHeader('Referrer-Policy', 'no-referrer');
        res.setHeader('X-Content-Type-Options', 'nosniff');
        await require('./artifacts').serve(req, res, file);
        return true;
      }
      const match = /^\/api\/schedules(?:\/([^/]+)(?:\/(pause|resume|run|runs|confirm-ended))?)?$/.exec(p);
      if (!match) throw error('SCHEDULE_MISSING', 'Schedule route not found');
      const [, id, action] = match;
      const methods = operations[action || (id === 'preview' ? 'preview' : id ? 'item' : 'list')];
      const operation = Object.hasOwn(methods, req.method) && methods[req.method];
      if (!operation) {
        res.setHeader('Allow', Object.keys(methods).join(', '));
        throw error('METHOD_NOT_ALLOWED', 'Method not allowed');
      }
      const engine = getEngine();
      if (!engine) throw error('SCHEDULE_UNAVAILABLE', 'Schedule service is unavailable');
      if (req.method === 'GET') {
        const data = engine.snapshot();
        return sendRead(send, res, operation, data, id, url.searchParams, local, capabilities, scheduleOutputs);
      }

      const { revision, ...input } = await scheduleInput(req, operation);
      if (operation==='confirmEnded') send(res,200,await engine.confirmEnded(id,revision,input.runId));
      else if (operation === 'preview') send(res, 200, engine.preview(input.trigger));
      else if (operation === 'runNow' || operation === 'resume') {
        const item = itemFor(engine.snapshot(), id);
        if (!item.target.appId && !capabilities.cli.some(cli => cli.available)) {
          throw error('SCHEDULE_UNAVAILABLE', 'Schedule runner is unavailable');
        }
        if (operation === 'runNow') {
          const { run, seq, replayed } = await engine.runNow(id, revision, input.requestId, input.retryRunId);
          send(res, replayed ? 200 : 201, { run: runView(run, local), seq });
        } else sendItem(send, res, 200, await engine.resume(id, revision), local);
      } else {
        const result = operation === 'create' ? await engine.create(input) : await engine[operation](id, revision, input);
        sendItem(send, res, operation === 'create' ? 201 : 200, result, local);
      }
    } catch (cause) {
      const status = statusFor.get(cause.code);
      if (status) send(res, status, { error: cause.message, code: cause.code });
      else {
        logError('schedules-api', cause);
        send(res, 503, { error: 'Schedule service is unavailable', code: 'SCHEDULE_UNAVAILABLE' });
      }
    }
    return true;
  };
}

function addOutputs(rows, runs, scheduleOutputs) {
  const ids = new Set(rows.map(row => row.id));
  const outputs = scheduleOutputs(runs.filter(row => ids.has(row.id)));
  for (const row of rows) Object.assign(row, appOutputView(outputs, row.id));
}

function sendRead(send, res, operation, data, id, query, local, capabilities, scheduleOutputs) {
  const { schedules, runs, seq } = data;
  if (operation === 'list') {
    const last = new Map();
    for (const run of runs.sort(newestFirst)) if (!last.has(run.scheduleId)) last.set(run.scheduleId, run);
    const items = schedules.filter(item => item.state !== 'archived').map(item => ({
      ...scheduleView(item, local), lastRun: runView(last.get(item.id), local),
    }));
    if (local) addOutputs(items.map(item => item.lastRun).filter(Boolean), [...last.values()], scheduleOutputs);
    const cli = local ? capabilities.cli : capabilities.cli.map(({ id, label, available, reason, accountIds, referenceMode }) =>
      ({ id, label, available, reason, accountIds, referenceMode }));
    send(res, 200, { items, seq, capabilities: { ...capabilities, cli, ...(local ? { appOutputRetention: retention } : { apps: undefined }) } });
  } else {
    const item = itemFor(data, id);
    if (operation === 'get') sendItem(send, res, 200, { item, seq }, local);
    else {
      const history = runs.filter(run => run.scheduleId === id);
      const page = historyPage(query, history, local);
      if (local) addOutputs(page.items, history, scheduleOutputs);
      send(res, 200, { ...page, seq });
    }
  }
  return true;
}

function sendItem(send, res, status, { item, seq }, local) {
  send(res, status, { item: scheduleView(item, local), seq });
}

module.exports = { createScheduleRoutes };
