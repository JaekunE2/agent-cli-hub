import test from 'node:test'
import assert from 'node:assert/strict'
import {session} from './profiles.mjs'
import {muse} from './muse.mjs'

test('초기 빈 화면과 전환 중인 이전 대화를 반환하지 않는다',async()=>{
  const old={threadUrl:'home',messages:[{role:'user',text:'이전'}]}
  const next={threadUrl:'side',messages:[{role:'user',text:'한글 새 대화'}]}
  const reads=[{messages:[]},old,old,{...old,threadUrl:'side'},next]
  const driver={
    status:async()=>({loggedIn:true}),
    listChats:async()=>({chats:[{index:1,title:'테스트'}]}),
    openChat:async()=>{},
    readChat:async()=>reads.shift()
  }
  assert.deepEqual((await muse(driver,'restore',{})).messages,old.messages)
  assert.deepEqual((await muse(driver,'open',{index:1,title:'테스트'})).messages,next.messages)
})

test('자동 연결은 숨기고 로그인 요청은 인증 상태와 관계없이 전용 창을 표시한다',async()=>{
  const events=[]
  let valid=true,stored=false,running=false,visible=false
  const driver=session({
    isRunning:()=>running,
    launch:async()=>{running=true;events.push('background')},
    status:async()=>({loggedIn:valid}),
    close:async()=>{running=false;events.push('release')}
  },async()=>({
    isRunning:()=>visible,
    launch:async()=>{visible=true;events.push('visible')},
    page:{bringToFront:async()=>events.push('focus')},
    status:async()=>({loggedIn:valid}),
    login:async()=>{valid=true;events.push('login');return {loggedIn:true}}
  }),()=>stored)
  assert.equal((await driver.status()).loggedIn,false)
  assert.deepEqual(events,[])
  stored=true
  assert.ok((await driver.status()).loggedIn)
  assert.ok((await driver.login()).loggedIn)
  assert.equal(driver.visible(),true)
  assert.deepEqual(events,['background','release','visible','focus','login'])
  valid=false
  assert.equal((await driver.status()).loggedIn,false)
  assert.ok((await driver.login()).loggedIn)
  assert.deepEqual(events,['background','release','visible','focus','login','focus','login'])
  visible=false
  assert.ok((await driver.status()).loggedIn)
  assert.equal(events.at(-1),'background')
})
