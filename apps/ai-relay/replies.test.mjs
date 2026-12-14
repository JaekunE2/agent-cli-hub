import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {chromium} from '../muse-dots/node_modules/playwright-core/index.mjs'

test('Dots의 마지막 답변은 Muse 대화에 한 번만 복원하고 다른 대화에는 표시하지 않는다',async t=>{
  const browser=await chromium.launch({channel:'chrome',args:['--disable-gpu']})
  t.after(()=>browser.close())
  const page=await browser.newPage({viewport:{width:340,height:620}})
  page.setDefaultTimeout(3500)
  const goal='@Dots 인사해줘',replyTo='123456abcdef'
  let messages=[]
  await page.route('**/*',route=>{
    const req=route.request(),path=new URL(req.url()).pathname.split('/').pop()
    if(req.method()==='GET'){
      const file=path||'index.html'
      if(!['ui.js','sessions.js','index.html','style.css','team.js'].includes(file))return route.abort()
      const dir=file==='team.js'?'./':'../muse-dots/'
      return route.fulfill({contentType:file.endsWith('js')?'text/javascript':file.endsWith('css')?'text/css':'text/html',
        body:readFileSync(new URL(dir+file,import.meta.url))})
    }
    if(path==='api'){
      const {value}=req.postDataJSON()
      if(value.start){
        messages=[{role:'user',text:goal},{role:'assistant',text:'[AI Relay '+replyTo+']\n@Dots 안녕\n[/끝]'}]
        return route.fulfill({json:{id:'job',running:true,count:0,status:'전송 중'}})
      }
      return route.fulfill({json:{running:false,status:'답변 도착',direct:{replyTo,name:'Dots',text:'반가워요'}}})
    }
    return route.fulfill({json:{ready:true,messages}})
  })
  await page.goto('http://localhost/app-muse-dots/test/')
  await page.locator('.relay-chat').waitFor()
  const input=page.locator('form textarea')
  await input.fill(goal)
  await input.press('Enter')
  const bubble=page.locator('main article[data-peer="Dots"]')
  await bubble.waitFor()
  assert.equal(await bubble.locator('span').textContent(),'반가워요')
  assert.equal(await page.locator('.chat-link').isVisible(),false)
  await page.reload()
  await bubble.waitFor()
  assert.equal(await bubble.count(),1)
  messages=[]
  await page.click('#history')
  await bubble.waitFor({state:'detached'})
})
