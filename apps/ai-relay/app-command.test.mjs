import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {chromium} from './muse/node_modules/playwright-core/index.mjs'

test('앱 호출, 최근 결과, 명시적 실행과 일반 대화 분리',async t=>{
  const browser=await chromium.launch({channel:'chrome',args:['--disable-gpu']})
  t.after(()=>browser.close())
  const p=await browser.newPage({viewport:{width:350,height:680}})
  p.setDefaultTimeout(4000)
  let chats=0
  await p.addInitScript(()=>{
    window.runs=0
    window.api=async path=>{
      if(path==='/api/apps')return {apps:[{name:'테스트 앱',id:'demo',actions:[{kind:'command',label:'분석',id:'check'}]}]}
      if(path.endsWith('/files'))return {data:[{name:'result.json'}]}
      if(path.includes('/data?'))return {data:{value:123}}
      if(path.endsWith('/runs'))return {runs:[]}
      if(path.endsWith('/run')){window.runs++;return {run:{status:'ok',stdout:'완료됨'}}}
      throw Error()
    }
  })
  await p.route('**/*',route=>{
    const req=route.request(),name=new URL(req.url()).pathname.split('/').pop()||'index.html'
    if(req.method()==='POST'){
      if(name==='chat')chats++
      return route.fulfill({json:{ready:true,messages:[],running:false}})
    }
    const dir=['team.js','app-output.js','hub-apps.js'].includes(name)?'./':'./muse/'
    return route.fulfill({body:readFileSync(new URL(dir+name,import.meta.url)),
      contentType:name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html'})
  })
  await p.goto('http://localhost/app-ai-relay/test/muse/')
  await p.locator('.relay-chat').waitFor()
  const input=p.locator('form textarea')
  await input.fill('@')
  await p.getByText('@app',{exact:true}).click()
  await p.getByText('테스트 앱',{exact:true}).click()
  await p.locator('.app-reply pre').waitFor()
  assert.match(await p.textContent('.app-reply pre'),/123/)
  await input.fill('테스트 앱 결과 보여줘')
  await input.press('Enter')
  await p.waitForFunction(()=>!document.querySelector('form textarea').value)
  assert.equal(await p.evaluate(()=>runs),0)
  await p.getByText('분석 실행').click()
  await p.getByText(/완료됨/).waitFor()
  assert.equal(await p.evaluate(()=>runs),1)
  await input.fill('@app demo')
  await input.press('Enter')
  await p.waitForFunction(()=>!document.querySelector('form textarea').value)
  await p.setInputFiles('input[type=file]',{name:'화면.png',mimeType:'image/png',buffer:await p.screenshot()})
  await p.waitForFunction(()=>document.querySelector('.relay-thumb')?.naturalWidth>0)
  assert.equal(chats,0)
})
