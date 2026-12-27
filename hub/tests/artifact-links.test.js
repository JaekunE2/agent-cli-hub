'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const artifacts = require('../artifacts');

test('explicit assistant links include custom formats within this session only', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-linked-'));
  const cwd = path.join(dir,'out');
  fs.mkdirSync(cwd);
  const names = ['시안 (최종).html','mock.customformat','README','change.js','fix.ts','worker.py','info.key','.hidden','input.unknown'];
  for (const name of names) fs.writeFileSync(path.join(cwd,name),'test');
  fs.writeFileSync(path.join(dir,'other.unknown'),'test');
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const ts = new Date(Date.now()-500).toISOString();
  const index = new Map([['one',{cwd,offset:1,msgs:[
    {role:'user', text:'[입력](input.unknown)',ts},
    {role:'assistant',ts,text:[
      ...names.slice(0,-1).map(name=>'[열기]('+encodeURI(name)+')'),
      '[외부](../other.unknown)', '[원격](https://example.org/other.unknown)'
    ].join('\n')}
  ]}]]);
  index.updateFile = async()=>{};
  const service = artifacts({dir,index});
  const list = await service.list('one');
  assert.deepEqual(list.filter(x=>x.linked && x.main).map(x=>x.name).sort(),names.slice(0,3).sort());
  for (const name of ['change.js','fix.ts','worker.py']) {
    assert.equal(list.find(x=>x.name===name)?.main,false);
  }
  assert(!list.some(x=>['info.key','.hidden','input.unknown','other.unknown'].includes(x.name)));
  assert.deepEqual(await service.list('another'),[]);
});
