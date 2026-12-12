'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const vm = require('node:vm');
const fs = require('node:fs');
const ui = vm.createContext({ esc: s => s.replaceAll('<', '&lt;') });
vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/project-plan-capacity.js'), 'utf8'), ui);

const card = (id, file, after = []) => ({ title: '<' + id + '>', id, writePaths: file ? [file] : [], after });
test('rounds honor inherited directory boundaries, prerequisites and capacity', () => {
  const tasks = [card('A', 'Src/one'), card('B', 'src'), card('C', 'tests'), card('D', null, ['A','C'])];
  assert.equal(ui.projectRounds(tasks, 1).length, 4);
  assert.equal(ui.projectRounds(tasks, 2).length, 2);
  assert.equal(ui.projectRounds(tasks, 6).length, 2);
  const html = ui.projectRoundComparison(tasks, 3);
  assert.match(html, /3개씩 2단계/);
  assert.match(html, /최소 한도 2개/);
  assert.doesNotMatch(html, /<A>/);
  assert.match(html, /&lt;A> \/ &lt;C>/);
});

test('unknown paths, missing dependencies or invalid graphs never get a prediction', () => {
  const a = card('A', 'app');
  for (const b of [{ ...card('B', 'file'), writePaths: undefined }, a, card('B', 'file', ['B']),
    card('B', 'file', ['unknown']), { ...card('B', 'file'), planTarget: {} }]) {
    assert.equal(ui.projectRoundComparison([a, b]), '');
  }
  assert.match(ui.projectRoundComparison([a, card('B', 'app/file')]), /단계가 줄지 않습니다/);
});
