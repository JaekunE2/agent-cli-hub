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
  const team=collaboration(async()=>async(name,text,tag)=>{
    calls.push({name,tag})
    const msg=calls.length===1?'@나 확인':name==='Dots'?'@Muse 검토안':'@나 수신 확인'
    return tag+'\n'+msg+'\n[/끝]'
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
    window.go=()=>{input.value='다시해주세요';return send(false)}
    window.paint=tag=>{chatFeed.innerHTML=row(tag)}
  })
  assert.ok(await page.evaluate(()=>go()))
  const paint=()=>page.evaluate(tag=>paint(tag),calls.at(-1).tag.slice(10,-1))
  await paint()
  await page.getByText(/전달되지 않았습니다/).waitFor({timeout:4000})
  assert.ok(await page.evaluate(()=>go()))
  await page.evaluate(tag=>paint(tag),calls[1].tag.slice(10,-1))
  await page.locator('[data-peer=Muse]').waitFor({timeout:4000})
  assert.deepEqual(calls.map(c=>c.name),['Dots','Dots','Muse'])
  assert.equal(new Set(calls.map(c=>c.tag)).size,3)
  assert.equal(await page.evaluate(()=>go()),false)
})
