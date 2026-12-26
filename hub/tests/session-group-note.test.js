'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createTermManager} = require('../term-manager');
const {createSessionRoutes} = require('../routes-sessions');

test('group notes are private to note reads and survive renames, reassignment and restarts', async t => {
  const baseDir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'hub-notes-'));
  t.after(() => fs.rmSync(baseDir, {recursive:true, force:true}));
  const hub = {baseDir};
  Object.assign(hub,createTermManager(hub));
  const routes = createSessionRoutes(hub);
  const call = async (id, body, auth = true) => {
    const url = new URL('/api/session-groups' + (id ? '/note?id=' + id : ''),'http://localhost');
    let result;
    await routes.handleSessionRoutes(url.pathname,url,{method:body?'POST':'GET'},null,
      async()=>body, (_,status,data)=>{result={status,...data}}, ()=>auth);
    return result;
  };
  const create = async name => (await call('', {action:'create',name})).group.id;
  const a = await create('A'), b = await create('B');
  const note = '# 작업\n- Keep this private';
  assert.equal((await call(a,undefined,false)).status,401);
  assert.equal((await call('unknown')).status,404);
  assert.equal((await call(a,{note:'x'.repeat(20001),noteAt:0})).status,400);
  const r = await call(a,{note,noteAt:0});
  assert.equal(r.note,note);
  assert.ok(r.noteAt > 0);
  assert.equal((await call(a,{note:'overwrite',noteAt:0})).status,409);
  assert.equal((await call(b)).note,'');
  assert.equal((await call('',{action:'mute-completion',id:a,muted:'false'})).status,400);
  assert.equal((await call('',{action:'mute-completion',id:a,muted:true})).status,200);
  await call('',{action:'rename',id:a,name:'Renamed'});
  await call('',{action:'assign',keys:['term:9'],groupId:a});
  const groups = (await call('')).sessionGroups;
  assert.ok(!JSON.stringify(groups).includes('Keep this private'));
  assert.equal(groups.groups.find(g=>g.id===a).hasNote,true);
  assert.equal(createTermManager({baseDir}).loadSessionGroups().groups.find(g=>g.id===a).muteCompletion,true);
  assert.equal(createTermManager({baseDir}).loadSessionGroups(a).groups.find(g=>g.id===a).note,note);
  assert.equal((await call(a,{note:'',noteAt:r.noteAt})).note,'');
  assert.equal((await call(a)).note,'');
  await call(b,{note,noteAt:0});
  await call('',{action:'delete',id:b});
  assert.equal((await call(b)).status,404);
  assert.ok(!fs.readFileSync(path.join(baseDir,'session-groups.json'),'utf8').includes('Keep this private'));
});
