'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

function screen(hostname = 'localhost') {
  const ctx = vm.createContext({
    document:{ addEventListener() {} }, location:{ hostname }, scheduleDate:() => '',
    state:{ terms:[] }, esc:s => String(s).replaceAll('<','&lt;'),
  });
  for (const name of ['schedule-trigger','schedule-history','schedules-ui']) {
    vm.runInContext(fs.readFileSync(require.resolve('../public/' + name), 'utf8'), ctx);
  }
  return ctx;
}

test('predecessors include event schedules but exclude descendants, self and archived rows', () => {
  const rows = ['base','follow','check','failure','archived'].map((id,i) => ({
    id, trigger:i ? { event:i === 3 ? 'failed' : 'succeeded', target:['','base','follow','check'][i] } : {},
    state:i === 4 ? 'archived' : 'active',
  }));
  const sources = screen().schedulePredecessors(rows, 'check');
  assert.deepEqual(sources.map(s => s.id), ['base','follow']);
});

test('history escapes parent names and shows eligible retries only on the local UI', () => {
  const run = { id:'abc', status:'failed', retryable:true, parentRunId:'source-id', parentScheduleId:'p' };
  const parents = [{ id:'p', name:'<tag>' }];
  const html = screen().scheduleRunRow(run, parents);
  assert.match(html, /data-retry-step="abc"/);
  assert.match(html, /&lt;tag> · source-id/);
  assert.doesNotMatch(screen('remote').scheduleRunRow(run, parents), /data-retry-step|source-id/);
  assert.doesNotMatch(screen().scheduleRunRow({ ...run, status:'interrupted' }), /data-retry-step/);
});

test('same-app follow-up is local, and cadence still names a filtered parent', () => {
  const row = { id:'b', name:'summary', prompt:'', target:{ appId:'app', actionId:'sum' },
    trigger:{ kind:'event', event:'succeeded', target:'a' } };
  const render = local => screen().scheduleRows([row], [], local, false, [], true,
    [{ id:'app', actions:[{ id:'sum' }] }], [{ id:'a', name:'collect' }]);
  assert.match(render(true), /collect 성공 후/);
  assert.match(render(true), /data-schedule-action="follow"/);
  assert.doesNotMatch(render(false), /data-schedule-action="follow"/);
});

test('each step appears once even when a parent is missing or appears last', () => {
  const base={id:'base',name:'base',trigger:{kind:'interval'}};
  const follow={id:'follow',trigger:{event:'succeeded',target:'base'}};
  const end={id:'end',trigger:{event:'failed',target:'follow'}};
  const ui=screen();
  const render = rows => ui.scheduleGroups(rows,row=>'<li>'+row.id+'</li>');
  assert.match(render([end,follow,base]),/<li>base<\/li><li>follow<\/li><li>end<\/li>/);
  assert.match(render([end,follow]),/<li>follow<\/li><li>end<\/li>/);
});
