'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const {EventEmitter}=require('node:events');
const attach=require('../terminal-viewer');
const {broadcast}=require('../terminal-output');

function setup(query='', readOnly=false) {
  const t={id:'1',startedAt:23,exited:null,clients:new Set(),buf:'head'+'a'.repeat(30000)};
  const frames=[],input=[],sizes=[],end=[];
  const hub={terms:new Map([[t.id,t]]),
    async writeInteractiveTerm(_,text){input.push(text);return true},
    resizeTerm(_,cols,rows){sizes.push([cols,rows]);return true}};
  const ws=new EventEmitter();
  ws.close=code=>{end.push(code);ws.emit('close')};
  ws.send=s=>frames.push(JSON.parse(s));
  attach(hub,t,ws,new URL('http://localhost/?'+query),{relay:true,readOnly,inputError:assert.fail});
  const send=m=>ws.emit('message',JSON.stringify(m));
  const interact=()=>{
    send({type:'input',data:'abc'});
    send({type:'resize',cols:75,rows:25});
  };
  const visible=v=>send({type:'viewer',visible:v,deferOutput:true,probe:true});
  return {hub,t,frames,input,sizes,end,ws,visible,interact};
}

test('read-only relay never writes or expands its bounded view on resume',()=>{
  const {t,frames,input,sizes,visible,interact}=setup('start=23',true);
  assert.equal(frames[1].data.length,24576);
  visible(false);
  t.buf+='b'.repeat(30000);
  broadcast(t,{type:'data',data:'b'.repeat(30000)});
  assert.equal(frames.length,2);
  visible(true);
  assert.equal(frames[2].data,'\x1bc'+'b'.repeat(24576));
  interact();
  assert.deepEqual(input,[]);
  assert.deepEqual(sizes,[]);
  assert.equal(t.lastScreenUseAt,undefined);
});

test('a stale viewer cannot receive an initial snapshot or replay into a new launch',()=>{
  const stale=setup('start=24');
  assert.deepEqual(stale.end,[4009]);
  assert.deepEqual(stale.frames,[]);
  const {t,hub,frames,input,sizes,end,visible,interact}=setup('start=23');
  visible(false);
  interact();
  assert.deepEqual(input,[]);
  assert.deepEqual(sizes,[]);
  visible(true);
  interact();
  assert.deepEqual(input,['abc']);
  assert.deepEqual(sizes,[[75,25]]);
  visible(false);
  assert.equal(frames.at(-1).type,'viewer-ack');
  const count=frames.length;
  t.buf+='old';
  hub.terms.set('1',{...t,startedAt:25});
  visible(true);
  assert.deepEqual(end,[4009]);
  assert.equal(t.clients.size,0);
  assert.equal(frames.length,count);
});
