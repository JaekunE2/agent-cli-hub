'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
module.exports=({sources})=>{
  test('native feeds select the correct queue and never forward request bodies',async t=>{
    const baseDir=fs.mkdtempSync(path.join(os.tmpdir(),'hub-feed-'));
    t.after(()=>fs.rmSync(baseDir,{force:true,recursive:true}));
    const ticket={id:'g1-0011',status:'released',exitCode:0,endedAt:21};
    const inbox=[{id:'a'.repeat(32),type:'request',body:'private'},{id:'b'.repeat(32),type:'request',resolved:true}];
    const hub={baseDir,port:7777,chbookActivity:{view:()=>({inbox})}};
    const get=sources(hub,()=>12);
    assert.deepEqual(await get('gpu'),[]);
    fs.writeFileSync(path.join(baseDir,'gpu-queue.json'),JSON.stringify({tickets:[ticket,{...ticket,exitCode:1}]}));
    assert.deepEqual(await get('gpu'),['g1-0011/21']);
    assert.deepEqual(await get('chbook'),[inbox[0].id]);
    assert.deepEqual(await get('error'),['12']);
    hub.port=7778;
    assert.deepEqual(await get('gpu'),[]);
    fs.writeFileSync(path.join(baseDir,'gpu-queue-7778.json'),'{');
    await assert.rejects(get('gpu'));
  });
};
