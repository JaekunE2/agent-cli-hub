'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {createRequire} = require('node:module');
const pkg = createRequire(path.resolve(process.argv[2],'payload/hub/server.js'));
const engine = pkg('./terminal-engine');
const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hub-pty-'));
const file = path.join(dir,'terms-state.json');
const original = {savedAt:new Date().toISOString(),termSeq:9,terms:[{id:'9'}]};
const next = {...original,savedAt:new Date(Date.now()+1000).toISOString(),termSeq:10,terms:[{id:'10',meta:{label:'세션'}}]};
fs.writeFileSync(file,JSON.stringify(original));
assert.deepEqual(engine.load(file),original);
const db = path.join(dir,'terms-state.sqlite3');
assert.ok(fs.existsSync(db));
assert.deepEqual(JSON.parse(fs.readFileSync(file)),original);
engine.save(file,next);
assert.deepEqual(JSON.parse(fs.readFileSync(file)),original);
const legacy={...next,savedAt:new Date(Date.now()+2000).toISOString(),termSeq:11,terms:[{id:'11'}]};
fs.writeFileSync(file,JSON.stringify(legacy));
assert.deepEqual(engine.load(file),next);
assert.deepEqual(require('../hub/terminal-engine').load(file),legacy);
fs.writeFileSync(file,'broken JSON');
const reopened=pkg('./checkpoint-compat')(pkg('../runtime/hub-native.node'));
assert.deepEqual(reopened.load(file),next);
assert.throws(()=>engine.save(file,{termSeq:11}));
fs.unlinkSync(file);
engine.save(file,next);
assert.equal(fs.existsSync(file),false);
assert.deepEqual(engine.load(file),next);
fs.writeFileSync(file,JSON.stringify(original));
fs.writeFileSync(db,'damaged');
assert.throws(()=>engine.load(file));
assert.throws(()=>engine.save(file,next));
assert.equal(fs.readFileSync(db,'utf8'),'damaged');
fs.unlinkSync(db);
assert.throws(()=>reopened.save(file,next));
const restarted=pkg('./checkpoint-compat')(pkg('../runtime/hub-native.node'));
assert.throws(()=>restarted.load(file));
assert.throws(()=>restarted.save(file,next));
assert.equal(fs.existsSync(db),false);
fs.unlinkSync(db+'.initialized');
fs.writeFileSync(file,'broken JSON');
assert.throws(()=>engine.load(file));
assert.throws(()=>engine.save(file,next));
assert.equal(fs.existsSync(db),false);
fs.unlinkSync(file);
fs.rmdirSync(dir);

const child = "process.stdin.setEncoding('utf8');process.stdin.once('data',s=>{"+
  "console.log(s.trim()==='ping'?'완료🙂':'bad');process.stdin.pause()});"+
  "console.log('READY');setTimeout(()=>process.exit(7),5000).unref()";
const p = engine.spawn(process.execPath,['-e',child],{
  env:{SystemRoot:process.env.SystemRoot,Path:process.env.Path},cwd:process.cwd(),cols:90,rows:32
});
assert.ok(p.pid>0);
let sent=false, output='';
p.onData(data=>{
  output+=data;
  if (!sent && output.includes('READY')) {
    sent=true;
    p.resize(100,35);
    p.write('ping\r');
  }
});
process.exitCode=1;
p.onExit(({exitCode})=>{
  assert.equal(exitCode,0);
  assert.ok(output.includes('완료🙂'),'missing final UTF-8 data');
  console.log('Native PTY and SQLite checkpoint checks passed');
  process.exitCode=0;
});
