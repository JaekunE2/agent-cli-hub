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

test('저장한 인증으로 창 없이 연결하고, 만료되면 사용자 요청 때만 로그인',async()=>{
  const events=[]
  let valid=true,stored=false,running=false
  const driver=session({
    isRunning:()=>running,
    launch:async()=>{running=true;events.push('background')},
    status:async()=>({loggedIn:valid}),
    close:async()=>{running=false;events.push('release')}
  },async()=>({
    login:async()=>{valid=true;events.push('login');return {loggedIn:true}},
    close:async()=>events.push('close')
  }),()=>stored)
  assert.equal((await driver.status()).loggedIn,false)
  assert.deepEqual(events,[])
  stored=true
  assert.ok((await driver.status()).loggedIn)
  assert.ok((await driver.login()).loggedIn)
  valid=false
  assert.equal((await driver.status()).loggedIn,false)
  assert.deepEqual(events,['background'])
  assert.ok((await driver.login()).loggedIn)
  assert.deepEqual(events,['background','release','login','close','background'])
})
