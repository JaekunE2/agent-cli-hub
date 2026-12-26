'use strict';
const { test } = require('node:test');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
const assert = require('node:assert/strict');

test('a late board response does not undo a newer version or replace a different selection', async () => {
  const src = fs.readFileSync(path.join(__dirname,'../public/app-core.js'),'utf8');
  const state = {sel:{kind:'projects',id:'a'}, projects:[]};
  const pending = [];
  const api = url => new Promise(done => pending.push({url,done}));
  const board = vm.runInNewContext(src.slice(src.indexOf('const projectBoardReadAt'),src.indexOf('window.refreshProjects =')) +
    '({refreshProjects,projectBoardUrl,projectBoardReadAt})',{state,api,queueHubPaint(){}});
  const old = board.refreshProjects();
  const fresh = board.refreshProjects();
  assert.equal(pending[0].url,'/api/projects?board=a');
  const row = {id:'a',revision:2,currentVersion:'2'};
  pending[1].done({projects:[row],harness:{enabled:true}});
  await fresh;
  pending[0].done({projects:[{id:'a',revision:1}]});
  await old;
  assert.equal(state.projects[0],row);
  assert.ok(board.projectBoardReadAt.has(row));
  const leaving = board.refreshProjects();
  state.sel = {kind:'term',id:'9'};
  pending[2].done({projects:[{id:'a',revision:3}]});
  await leaving;
  assert.equal(state.projects[0],row);
  assert.equal(board.projectBoardUrl(),'/api/projects?board=.');
  assert.equal(board.projectBoardUrl('b'),'/api/projects?board=b');
});

test('observing unchanged project sessions does not clone unrelated history', t => {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-ledger-'));
  t.after(() => fs.rmSync(dir, {recursive:true,force:true}));
  const store = require('../projects')(path.join(dir,'projects.json'));
  const p = store.save({name:'a',goal:'',cwd:dir,tasks:[],termIds:[]});
  const pairs = [{projectId:p.id,sessionId:'s',agent:'codex'}];
  store.remember(pairs);
  const clone = t.mock.method(global,'structuredClone');
  store.remember(pairs);
  assert.equal(clone.mock.callCount(),0);
});
