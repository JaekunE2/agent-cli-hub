import test from 'node:test'
import assert from 'node:assert/strict'
import {EventEmitter,once} from 'node:events'
import {monitor} from './connection.mjs'
import {recovery} from './recovery.mjs'
import {session} from './profiles.mjs'
import {app} from './server.mjs'
import {muse} from './muse.mjs'

test('실패 간격을 늘리고 복구하면 초기화한다',async()=>{
  let time=0,tries=0,connected=false
  const heal=recovery(async()=>({connected}),async()=>{tries++},()=>time)
  for(time of [0,1000,5000,13000,14999])await heal()
  assert.equal(tries,2)
  connected=true
  await heal()
  connected=false
  await heal()
  assert.equal(tries,3)
})

function fixture(){
  const page=new EventEmitter()
  monitor(page)
  function open(){
    const socket=new EventEmitter()
    socket.url=()=>'wss://hatch.metaaivm.com/'
    page.emit('websocket',socket)
    socket.emit('framereceived')
    return socket
  }
  const events=[]
  page.reload=async()=>{events.push('reload');open()}
  const bg={page,isRunning:()=>true,status:async()=>({loggedIn:true}),
    relayContext:async()=>'ok',chat:async()=>{events.push('chat');return {reply:'ok'}}}
  const driver=session(bg)
  open().emit('close')
  return {driver,events,bg}
}

test('로그인 창은 사용 중이면 보류하고 유휴 상태에서만 복구한다',async()=>{
  for(const busy of [true,false]){
    const {bg,events}=fixture()
    bg.page.evaluate=async()=>busy
    bg.page.bringToFront=async()=>{}
    bg.login=bg.status
    const driver=session({isRunning:()=>false},async()=>bg)
    await driver.login()
    await driver.maintain()
    assert.deepEqual(events,busy?[]:['reload'])
  }
})

test('끊긴 상태에서 전송 전 복구하고 초안이 있으면 중지한다',async()=>{
  for(const blocked of [false,true]){
    const {driver,events,bg}=fixture()
    if(blocked)bg.relayContext=async()=>{throw Error()}
    const result=await muse(driver,'chat',{text:'test'})
    assert.deepEqual(events,blocked?[]:['reload','chat'])
    if(blocked)assert.equal(result.connected,false)
    else assert.ok((await driver.connection()).lastDrop.restoredAt)
  }
})

test('대화 복원과 동시에 요청한 릴레이는 읽기를 마친 뒤 시작한다',async t=>{
  let ready,release
  const reading=new Promise(r=>ready=r),gate=new Promise(r=>release=r)
  const driver={status:async()=>({loggedIn:true}),context:async()=>'current',
    readChat:async()=>{ready();await gate;return {messages:[{text:'기록'}]}}}
  const server=app(()=>driver).listen(0,'127.0.0.1')
  t.after(()=>server.close())
  await once(server,'listening')
  const post=path=>fetch('http://127.0.0.1:'+server.address().port+'/'+path,{
    method:'POST',headers:{'x-muse-dots':'1','content-type':'application/json'},body:'{"account":1}'})
  const restore=post('restore')
  await reading
  const pending=post('context')
  setTimeout(release,60)
  assert.equal((await restore).status,200)
  assert.equal((await (await pending).json()).context,'current')
})

test('유휴 복구 도중 들어온 전송은 기다렸다 한 번만 실행한다',async t=>{
  const {driver,events,bg}=fixture()
  await driver.status()
  const reload=bg.page.reload
  let release
  const gate=new Promise(resolve=>{release=resolve})
  bg.page.reload=async()=>{bg.page.emit('repair');await gate;await reload()}
  const start=once(bg.page,'repair')
  const server=app(()=>driver,null,driver.maintain,10).listen(0,'127.0.0.1')
  t.after(()=>server.close())
  await start
  const response=fetch('http://127.0.0.1:'+server.address().port+'/chat',{
    method:'POST',headers:{'x-muse-dots':'1','content-type':'application/json'},
    body:JSON.stringify({account:1,text:'test'})
  })
  setTimeout(release,100)
  assert.equal((await (await response).json()).reply,'ok')
  assert.deepEqual(events,['reload','chat'])
})
