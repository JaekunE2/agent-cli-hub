'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { translateJs } = require('../../scripts/usage-translate.cjs');
const target = process.env.HUB_NATIVE_DEV === '1' ? 'debug' : 'release';
const moduleHandle = { exports: {} };
process.dlopen(moduleHandle, path.resolve(__dirname, '../../dist/native-target', target, 'hub_core.dll'));
const labels = ['5시간 세션','주간 (전체 모델)','주간 (Fable)','주간 (Opus)','주간 (Sonnet)','주간 ('];
const claudeLimits = value => JSON.parse(moduleHandle.exports.claudeLimits(JSON.stringify(value), labels));

const modernClaude = {
  limits: [
    { kind: 'weekly_model', group: 'weekly', scope: { model: { id: 'claude-fable-5-2' } }, percent: 93 },
    { kind: 'session', percent: 0 },
    { kind: 'weekly_all', percent: 64 },
  ],
};

test('Claude keeps 5-hour, overall weekly and Fable limits separate across response formats', () => {
  const keys = meters => meters.map(m => [m.name, m.usedPercent]);
  const expected = [['5시간 세션', 0], ['주간 (전체 모델)', 64], ['주간 (Fable)', 93]];
  assert.deepEqual(keys(claudeLimits(modernClaude)), expected);
  const fable = { utilization: 93, resets_at: '2027-01-03T00:00:00Z' };
  const legacy = { five_hour: { utilization: 0 }, seven_day: { utilization: 64 }, seven_day_fable: fable };
  assert.deepEqual(keys(claudeLimits(legacy)), expected);
  const mixed = claudeLimits({ limits: modernClaude.limits.slice(1), seven_day_fable: fable });
  assert.deepEqual(keys(mixed), expected);
  assert.equal(mixed[2].resetsAt, fable.resets_at);
});

function renderUsage(accounts, lang = 'ko', agyQuota) {
  const src = fs.readFileSync(path.join(__dirname, '../public/usage-ui.js'), 'utf8');
  const view = {};
  const context = vm.createContext({
    window: {}, state: { usage: { available: true, accounts }, agyQuota, usageLegacyGrid: true },
    $: selector => selector === '#view' ? view : null, ICO: { chevRight: '' }, agentIcon: () => '', systemTopHTML: () => '',
    replaceTabbedContent: (element, html) => { element.innerHTML = html; },
    esc: value => String(value).replaceAll('<', '&lt;'),
  });
  vm.runInContext(lang === 'en' ? translateJs(src) : src, context);
  vm.runInContext('paintUsage()', context);
  return view.innerHTML;
}

test('ring center and colors distinguish weekly balance from a 5-hour limit', () => {
  const source = fs.readFileSync(path.join(__dirname, '../public/usage-ui.js'), 'utf8');
  const ctx = vm.createContext({window:{},esc:String});
  vm.runInContext(source,ctx);
  const gauge = (outerUsed,innerUsed) => ctx.usageRingGaugeHTML({tone:'codex',outerUsed,innerUsed});
  const short = gauge(53,100);
  assert.match(short,/uring-fill codex"[^>]+r="43"/);
  assert.match(short,/uring-fill bad inner/);
  assert.match(short,/47%<\/strong>\s*<small>주간 남음/);
  assert.match(short,/5시간 0% · 소진/);
  assert.doesNotMatch(short,/uring-item tight/);
  const weekly = gauge(100,15);
  assert.match(weekly,/uring-fill bad"/);
  assert.match(weekly,/uring-fill codex inner/);
  assert.match(weekly,/0%<\/strong>\s*<small>주간 남음/);
  assert.match(weekly,/5시간 85%/);
  assert.match(gauge(null,80),/20%<\/strong>\s*<small>5시간 남음/);
  assert.doesNotMatch(gauge(5,null),/5시간|inner/);

  const en = vm.createContext({window:{},esc:String});
  vm.runInContext(translateJs(source),en);
  assert.match(en.usageRingGaugeHTML({outerUsed:53,innerUsed:100}),/5h 0% · exhausted/);
  assert.match(en.usageRingGaugeHTML({outerUsed:100,innerUsed:15}),/5h 85%/);
});

test('account cards show each available limit in the main view in both languages', () => {
  const accounts = [
    { id: 'claude', type: 'claude', label: 'Claude', ok: true, meters: claudeLimits(modernClaude) },
    { id: 'codex', type: 'codex', label: 'Codex', ok: true, meters: [
      { name: 'Codex 5-hour limit', usedPercent: 30 }, { name: 'Codex Weekly limit', usedPercent: 75 },
    ] },
  ];
  const agy = { groups: [{ name: 'Gemini', fiveH: 50, weekly: 80 }] };
  assert.match(renderUsage(accounts, 'ko', agy), /5시간<\/span>[^<]*<b[^>]*>100% 남음[\s\S]*주간 \(전체 모델\)<\/span>[^<]*<b[^>]*>36% 남음[\s\S]*주간 \(Fable\)<\/span>[^<]*<b[^>]*>7% 남음/);
  const en = renderUsage(accounts, 'en', agy);
  assert.match(en, /5h<\/span>[^<]*<b[^>]*>70% left[\s\S]*Weekly<\/span>[^<]*<b[^>]*>25% left/i);
  assert.match(en, /Gemini[\s\S]*50% left[\s\S]*20% left/i);
  const partial = renderUsage([{ ...accounts[0], meters: [accounts[0].meters[2]] }]);
  assert.match(partial, /주간 \(전체 모델\)<\/span><span class="ums">한도 정보 없음/);
  assert.match(partial, /주간 \(Fable\)<\/span>[^<]*<b[^>]*>7% 남음/);
});
