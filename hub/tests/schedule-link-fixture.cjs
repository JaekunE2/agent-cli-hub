'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { createScheduleEngine } = require('../schedules');

const after = (item, event = 'succeeded') => ({ kind:'event', event, target:item.id });

function fixture(t, busy = () => false) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'schedule-link-'));
  const file = path.join(dir, 'schedule.json');
  t.after(() => {
    fs.rmSync(file, { force:true });
    fs.rmdirSync(dir);
  });
  let now = Date.UTC(2026, 0, 1);
  const starts = [], evidence = new Map();
  const runner = {
    start({ runId, target }) {
      starts.push(target.actionId);
      evidence.set(runId, { state:'running' });
    },
    recover:id => evidence.get(id),
  };
  const open = () => createScheduleEngine({
    file, runner, appRunner:runner, clock:{ now:() => now },
    resolveTarget:target => ({ app:{ name:'app' }, action:{ label:'test' }, busy:busy(target) }),
    eventSource:async () => [], onError:assert.fail,
  });
  let engine = open();
  return {
    get engine() { return engine; }, starts, evidence,
    reopen() { engine = open(); },
    runs:() => engine.snapshot().runs,
    async add(name, parent, event) {
      return (await engine.create({ name, activate:true, target:{ appId:'app', actionId:name },
        trigger:parent ? after(parent, event) : { kind:'interval', everyMinutes:1 } })).item;
    },
    run:(item, source, key = randomUUID()) => engine.runNow(item.id, item.revision, key, source?.id),
    async tick(ms = 5000) { now += ms; await engine.tick(); },
    async finish(run, reason, details) {
      evidence.set(run.id, { state:'finished', result:{
        outcome:reason ? 'failed' : 'succeeded', exitCode:reason ? 1 : 0, reason, ...details,
      } });
      await this.tick();
    },
  };
}
module.exports = { fixture, after };
