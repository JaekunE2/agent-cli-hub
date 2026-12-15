import test from 'node:test'
import assert from 'node:assert/strict'
import {fileURLToPath} from 'node:url'
import {chromium} from './muse/node_modules/playwright-core/index.mjs'
import {collaboration} from './team.mjs'
import {retryRequest} from './team.js'

test('전달 재시도와 질문·금지·일반 지시 구분',()=>{
  for(const text of ['다시해주세요','다시 보내줘','그거 전달해','다시 전달하면서 고도화해줘 지속적으로','수정을 했는데 다시해봐','수신확인했어 그냥해'])
    assert.ok(retryRequest(text),text)
  for(const text of ['다시 보내지 마','다시 보내도 돼?','다시 해줘?','계속','파일도 보내도 돼','다시 전달하면서 취소해줘'])
    assert.ok(!retryRequest(text),text)
})

test('닫힌 번호로 작성된 후속 본문은 새 요청으로 이어지고 실제 상대 답변만 표시한다',async t=>{
  const browser=await chromium.launch({channel:'chrome',args:['--disable-gpu']})
  t.after(()=>browser.close())
  const page=await browser.newPage(),calls=[]
  const team=collaboration(async()=>async(name,text)=>{
    calls.push({name,text})
    const msg=calls.length===1?'@나 확인':name==='Dots'?'@Muse 검토안':'@나 수신 확인'
    return msg
  })
  await page.route('**/*',r=>{
    const path=new URL(r.request().url()).pathname
    if(path==='/team.js')return r.fulfill({path:fileURLToPath(new URL('team.js',import.meta.url)),contentType:'text/javascript'})
    if(path==='/api'){
      const j=team(r.request().postDataJSON().value)
      return r.fulfill({json:{...j,count:j.log.length}})
    }
    return r.fulfill({contentType:'text/html',body:'<main id="chatFeed"></main><div class="compose-row"><textarea></textarea></div>'})
  })
  await page.goto('http://localhost/')
  await page.evaluate(async()=>{
    const {link}=await import('/team.js')
    const input=document.querySelector('textarea')
    const row=tag=>'<div class="msg dot" data-relay-tag="'+tag+'"><div class="bubble">@Muse 검토안</div></div>'
    chatFeed.innerHTML=row('123456abcdef')+row('123456abcdef')+'<div class="msg dot">전달 미확인</div>'
    const send=link('Dots',input,()=>1,()=>{},async()=>'a'.repeat(24))
    window.sendNow=()=>send(false)
    window.go=()=>{input.value='다시해주세요';return send(false)}
    window.paint=body=>{
      chatFeed.innerHTML='<div class="msg user"><div class="bubble"></div></div><div class="msg dot"><div class="bubble">@Muse 검토안</div></div>'
      chatFeed.querySelector('.bubble').textContent=body
    }
  })
  const bar=page.locator('.relay-bar'),input=page.locator('textarea')
  assert.match(await bar.innerText(),/릴레이 대기/)
  await input.fill('뮤즈와 이 자료 재구성')
  assert.equal(await page.evaluate(()=>sendNow()),true)
  assert.equal(calls.length,0)
  await bar.getByRole('button',{name:'Dots만'}).click()
  assert.equal(await page.evaluate(()=>sendNow()),false)
  await input.fill('뮤즈와 이 자료 재구성 진행')
  assert.equal(await page.evaluate(()=>sendNow()),true)
  await bar.getByRole('button',{name:'Muse와 릴레이'}).click()
  assert.equal(await input.inputValue(),'@Muse 뮤즈와 이 자료 재구성 진행')
  assert.equal(calls.length,0)
  await input.fill('검토해줘')
  assert.match(await bar.innerText(),/일반 채팅 · Dots만/)
  await bar.getByRole('button',{name:'Muse와 릴레이'}).click()
  assert.equal(await input.inputValue(),'@Muse 검토해줘')
  assert.match(await bar.innerText(),/Dots → Muse · 전송 전/)
  assert.equal(calls.length,0)
  assert.ok(await page.evaluate(()=>go()))
  assert.match(await bar.innerText(),/진행 중/)
  await page.getByText(/사용자에게만 지정돼/).waitFor({timeout:4000})
  await input.fill('@Muse 검토 요청')
  await page.evaluate(()=>window.sendNow())
  await page.evaluate(()=>paint('@Muse 검토 요청'))
  await page.locator('[data-peer=Muse]').waitFor({timeout:4000})
  assert.match(await bar.innerText(),/답변 도착/)
  assert.deepEqual(calls.map(c=>c.name),['Dots','Dots','Muse'])
  for(const c of calls)assert.doesNotMatch(c.text,/AI Relay|번호|끝\]/)
  await input.fill('더해')
  assert.match(await bar.innerText(),/Dots → Muse/)
  await input.fill('계속 고도화해줘')
  assert.match(await bar.innerText(),/Dots → Muse/)
  await input.fill('새로운 개인 질문')
  assert.match(await bar.innerText(),/Dots만/)
  assert.equal(await page.evaluate(()=>go()),false)
})
