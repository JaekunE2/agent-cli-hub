import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {mkdtempSync,rmSync,readdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {app} from './server.mjs'
import {restartControl,requestRestart} from './restart.mjs'

test('Muse 전용 재시작은 구버전·비인증·작업 중 요청을 차단하고 새 인스턴스를 확인한다',async t=>{
  const root=mkdtempSync(join(tmpdir(),'muse-test-'))
  let release,entered,closed=0,visible=false
  const busy=new Promise(resolve=>entered=resolve)
  const driver={status:()=>new Promise(resolve=>{entered();release=()=>resolve({loggedIn:true})})}
  const start=async port=>{
    const s=app(()=>driver)
    await once(s.listen(port,'127.0.0.1'),'listening')
    restartControl(s,async()=>{if(visible)return false;closed++},root)
    return s
  }
  let server=await start(0)
  t.after(async()=>{
    release?.()
    if(server.listening)await new Promise(resolve=>server.close(resolve))
    rmSync(root,{recursive:true,force:true})
  })
  const port=server.address().port,base='http://127.0.0.1:'+port
  const headers={'x-muse-dots':'1','content-type':'application/json'}
  const post=path=>fetch(base+path,{method:'POST',headers,body:'{"account":1}'})
  const instance=server.instance
  await assert.rejects(requestRestart(base,undefined,root),/구버전/)
  assert.equal((await post('/restart')).status,403)
  const result=post('/status')
  await busy
  await assert.rejects(requestRestart(base,instance,root),/작업/)
  assert.equal(closed,0)
  release()
  assert.equal((await result).status,200)
  visible=true
  await assert.rejects(requestRestart(base,instance,root),/전용 Chrome 창/)
  assert.equal(server.listening,true)
  assert.equal(closed,0)
  visible=false
  await requestRestart(base,instance,root)
  assert.equal(closed,1)
  assert.equal(server.listening,false)
  server=await start(port)
  const actual=await (await fetch(base+'/health')).json()
  assert.notEqual(actual.instance,instance)
  assert.equal(actual.instance,server.instance)
  assert.equal(readdirSync(root).length,1)
})
