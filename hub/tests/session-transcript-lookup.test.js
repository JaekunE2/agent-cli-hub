'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { createSessionRoutes } = require('../routes-sessions');

test('missing sessions share a bounded scan and a newly created file is read once', async t => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'hub-lookup-')));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const project = path.join(dir, 'projects', 'folder');
  fs.mkdirSync(project, {recursive:true});
  const file = path.join(project, 'pending.jsonl');
  const index = new Map();
  const reads = [];
  index.updateFile = async (name, opts) => {
    reads.push([name, opts]);
    index.set('pending',{agent:'claude',file:name,msgs:[{role:'user',text:'ready'}]});
  };
  let scans = 0, release;
  const waiting = new Promise(done => { release=done; });
  const timer = setTimeout(release, 3000);
  t.after(() => { clearTimeout(timer); release(); });
  const hub = {index, terms:new Map(), claudeDir:dir, validSessionId:()=>true,
    getLastIndexAt:()=>0, refreshIndex:()=>{ scans++; return waiting; },
    projects:{hidden:()=>new Set()}, sessionDisplayTitle:()=> 'Fixture',
    conversationBranches:{resolveLinks(){}, getMsgEdits:()=>({}), rev:()=>0, lineageFor:()=>({})}};
  const {handleSessionRoutes} = createSessionRoutes(hub);
  const read = async () => {
    const url = new URL('http://localhost/api/transcript?id=pending');
    let result;
    await handleSessionRoutes(url.pathname,url,{method:'GET'},{},null,(_,code,data)=>{result=data},()=>true);
    return result;
  };
  const pages = await Promise.all([read(),read()]);
  assert.equal(scans,1);
  assert.ok(pages.every(page=>page.error));
  fs.writeFileSync(file,'{}\n');
  assert.equal((await read()).messages[0].text,'ready');
  assert.deepEqual(reads,[[file,{codexAnswers:true,workResults:true}]]);
});
