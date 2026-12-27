'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {setViewer,broadcast,outputSince}=require('../terminal-output');
const resync=require('../pty-resync');

function setup(){
  const t={buf:'before',cols:80,rows:20,clients:new Set(),meta:{},exited:null,
    vt:{resize(){},write(s,done){done()}}};
  const viewer=(extra={})=>{
    const ws={...extra,frames:[],send:s=>ws.frames.push(JSON.parse(s))};
    t.clients.add(ws);
    return ws;
  };
  const write=data=>{
    t.outputEnd=(t.outputEnd??t.buf.length)+data.length;
    t.buf=(t.buf+data).slice(-400000);
    broadcast(t,{type:'data',data});
  };
  return {t,viewer,write};
}

test('one offset per hidden viewer, no skipped writes on a second screen',()=>{
  const {t,viewer,write}=setup();
  const a=viewer(),b=viewer(),legacy=viewer(),preview=viewer({textPreview:true});
  setViewer(t,a,false,true);
  setViewer(t,legacy,false);
  write('abc');
  setViewer(t,a,false,true);
  setViewer(t,b,false,true);
  for(let i=0;i<500;i++)write('줄');
  assert.equal(a.frames.length,0);
  assert.equal(b.frames.length,1);
  assert.equal(legacy.frames.length,501);
  assert.equal(preview.frames.length,0);
  assert.deepEqual(a.deferredScreen,{offset:6});
  setViewer(t,a,true);
  setViewer(t,a,true);
  assert.deepEqual(a.frames,[{type:'data',replay:true,data:'abc'+'줄'.repeat(500)}]);
  write('end');
  setViewer(t,b,true);
  assert.equal(b.frames[1].data,'줄'.repeat(500)+'end');
  assert.equal(a.frames[1].data,'end');
});

test('a cursor that fell behind the ring resets once across HTTP and WS',()=>{
  const {t,viewer,write}=setup();
  const ws=viewer();
  setViewer(t,ws,false,true);
  write('x'.repeat(410000)+'final');
  assert.equal(outputSince(t,6).reset,true);
  assert.equal(outputSince(t,t.outputEnd-5).data,'final');
  setViewer(t,ws,true);
  assert.equal(ws.frames[0].data,'\x1bc'+t.buf);
  assert.equal(ws.deferredScreen,null);
});

test('a missed resize, recovery and exit reach a hidden viewer in order',()=>{
  const {t,viewer,write}=setup();
  const ws=viewer();
  setViewer(t,ws,false,true);
  write('busy');
  resync(t,{cols:70,rows:31,exited:0},'complete',()=>{});
  setViewer(t,ws,true);
  assert.deepEqual(ws.frames.map(x=>x.type),['resize','data','exit']);
  assert.equal(ws.frames[0].cols,70);
  assert.equal(ws.frames[1].data,'\x1bccomplete');
  assert.equal(ws.frames[2].code,0);
});
