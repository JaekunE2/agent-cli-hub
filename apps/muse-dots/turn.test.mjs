import test from 'node:test'
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {MuseDriver,SELECTORS} from './muse-driver.mjs'
import {watchTurn} from './turn.mjs'
import {EventEmitter} from 'node:events'

test('현재 메시지와 일치하는 서비스 거절만 인식하고 감시를 해제한다',async()=>{
  const page=Object.assign(new EventEmitter(),{evaluate:async()=>null,url:()=>'https://muse.ai/'})
  const watch=await watchTurn(page,SELECTORS,'테스트')
  const reject=(host,text,status=429)=>page.emit('response',{
    status:()=>status,url:()=>host+'/api/chat',
    request:()=>({method:()=>'POST',postData:()=>JSON.stringify({text})})
  })
  reject('https://muse.ai','다른 요청')
  reject('https://example.org','테스트')
  assert.equal(watch.rejected,undefined)
  reject('https://muse.ai','다른 요청',500)
  reject('https://muse.ai','다른 요청',500)
  assert.equal(watch.serviceError,undefined)
  reject('https://muse.ai','다른 요청',500)
  assert.equal(watch.serviceError,500)
  assert.equal(watch.rejected,undefined)
  reject('https://muse.ai','테스트')
  assert.equal(watch.rejected,429)
  watch.dispose()
  assert.equal(page.listenerCount('response'),0)
})

test('대화 개수가 그대로여도 새 사용자 메시지 뒤의 답변만 수집한다',async t=>{
  const browser=await chromium.launch({channel:'chrome',args:['--disable-gpu']})
  t.after(()=>browser.close())
  const page=await browser.newPage()
  await page.setContent(`<div data-hatch-composer-root><textarea></textarea></div>
    <div data-message-item data-message-role="user">이전</div>
    <div data-message-item data-message-role="assistant">지난 답변</div>`)
  const same=await watchTurn(page,SELECTORS,'이전')
  assert.equal(await same(),null)
  same.dispose()
  await page.evaluate(()=>{
    const box=document.querySelector('textarea')
    box.onkeydown=e=>{
      if(e.key!=='Enter')return
      e.preventDefault()
      document.querySelector('[data-message-role=user]').textContent='나: '+box.value
      box.value=''
      const answer=document.querySelector('[data-message-role=assistant]')
      answer.textContent=''
      setTimeout(()=>{answer.textContent='새 답변'},300)
    }
  })
  const d=new MuseDriver(),events=[]
  d.requirePage=async()=>page
  d.gotoApp=d.waitForComposer=async()=>{}
  d._isAppOrigin=()=>true
  const r=await d._run('새 질문',{timeoutMs:5000,onAccepted:()=>events.push('수신'),onPreview:s=>events.push(s)})
  assert.equal(r.reply,'새 답변')
  assert.equal(r.timedOut,undefined)
  assert.deepEqual(events,['수신','새 답변'])
})
