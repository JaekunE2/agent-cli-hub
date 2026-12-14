import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter} from 'node:events'
import {monitor,connection} from './connection.mjs'
import {muse} from './muse.mjs'
import {recovery} from './recovery.mjs'

test('Muse 자체 연결이 진행 중이면 자동 새로고침으로 끊지 않는다',async()=>{
  const page=new EventEmitter()
  monitor(page)
  let reloads=0
  const maintain=recovery(()=>connection(page),async()=>{reloads++})
  const open=()=>{
    const socket=Object.assign(new EventEmitter(),{url:()=>'wss://hatch.metaaivm.com/'})
    page.emit('websocket',socket)
    return socket
  }
  const previous=open()
  previous.emit('framereceived')
  previous.emit('close')
  const next=open()
  assert.equal((await maintain()).opening,true)
  next.emit('framereceived')
  assert.equal((await maintain()).connected,true)
  assert.equal(reloads,0)
})

test('로그인과 대화 읽기는 성공해도 502가 나면 전송을 차단하고 복구 후에만 허용한다',async()=>{
  const page=new EventEmitter()
  monitor(page)
  const open=host=>{
    const socket=Object.assign(new EventEmitter(),{url:()=>'wss://'+host+'/'})
    page.emit('websocket',socket)
    return socket
  }
  const failed=open('hatch.metaaivm.com')
  failed.emit('socketerror','Error during WebSocket handshake: Unexpected response code: 502')
  failed.emit('close')
  open('other.example').emit('framereceived',{})
  let sent=0
  const driver={
    status:async()=>({loggedIn:true}),
    connection:()=>connection(page),
    readChat:async()=>({messages:[{role:'assistant',text:'기록'}]}),
    chat:async()=>{sent++;return {reply:'응답'}}
  }
  const state=await muse(driver,'restore',{})
  assert.ok(state.ready)
  assert.equal(state.messages.length,1)
  assert.equal(state.connected,false)
  assert.equal(state.reason,'HTTP 502')
  const data={text:'테스트'}
  assert.equal((await muse(driver,'chat',data)).connected,false)
  assert.equal((await muse(driver,'context',{})).connected,false)
  const next=open('hatch.metaaivm.com')
  next.emit('framereceived',{})
  failed.emit('framereceived',{})
  assert.equal(sent,0)
  assert.equal((await muse(driver,'chat',data)).reply,'응답')
  assert.equal(sent,1)
  next.emit('close')
  assert.equal((await connection(page)).connected,false)
})
