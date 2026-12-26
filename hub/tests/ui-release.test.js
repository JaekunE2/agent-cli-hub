'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const vm = require('node:vm');
const release = require('../ui-release');
const i18n = { language: () => 'ko', forFile: () => null };
const routes = {'/':'public/index.html','/app.js':'public/app.js','/styles.css':'public/styles.css'};

test('last good UI stays available across missing routes, bad scripts and version changes', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-bundle-'));
  const file = name => path.join(root,'public',name);
  fs.mkdirSync(file(''));
  const html = '<html><link href="/styles.css"><script src="/app.js"></script><!--plugins--></html>';
  fs.writeFileSync(file('index.html'),html);
  fs.writeFileSync(file('app.js'),'start()');
  fs.writeFileSync(file('styles.css'),'body{}');
  let state;
  const ui = release({root,routes,i18n,pageTags:()=>'',onChange:s=>{state=s;}});
  t.after(()=>{ui.close(); fs.rmSync(root,{recursive:true,force:true});});
  const old = ui.text('/'), id = state.revision;
  assert.ok(old.includes('/app.js?v=' + id));
  fs.writeFileSync(file('index.html'),html.replace('</html>','<script src="/new.js"></script></html>'));
  assert.equal(ui.text('/'),old);
  assert.match(state.issue,/new.js/);
  fs.writeFileSync(file('index.html'),html);
  fs.writeFileSync(file('app.js'),'let x = (');
  assert.equal(ui.text('/'),old);
  assert.match(state.issue,/app.js/);
  assert.equal(ui.text('/app.js'), 'start()');
  fs.writeFileSync(file('app.js'),'start(2)');
  assert.notEqual(ui.text('/'),old);
  assert.equal(state.issue,'');
  assert.equal(ui.text('/app.js'), 'start(2)');
  assert.equal(ui.text('/app.js',id), 'start()');
  assert.equal(ui.snapshot(id).html, old);
  assert.equal(ui.snapshot('unknown').revision, state.revision);
  assert.equal(ui.snapshot().assets.get('/app.js').text, 'start(2)');
});

test('each production script and stylesheet is served by a registered route', () => {
  const root = path.resolve(__dirname,'..');
  const server = fs.readFileSync(path.join(root,'server.js'),'utf8');
  const map = vm.runInNewContext('('+server.split('const STATIC = ')[1].split('};')[0]+'})');
  const bundle = require('../ui-bundle').buildBundle(root,{...map,...routes,
    '/calendar.js':'public/calendar.js'},i18n,'');
  assert.ok(bundle.assets.size>90);
});
