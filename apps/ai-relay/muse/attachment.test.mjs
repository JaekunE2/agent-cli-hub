import test from 'node:test'
import assert from 'node:assert/strict'
import {chromium} from './node_modules/playwright-core/index.mjs'
import {waitFiles} from './files.mjs'
import {app} from './server.mjs'
import {once} from 'node:events'

test('첨부가 모두 준비될 때까지 대기하고 실제 HTTP 요청에서 이미지와 Markdown을 보존',async t=>{
  const browser=await chromium.launch({channel:'chrome',args:['--disable-gpu']})
  t.after(()=>browser.close())
  const page=await browser.newPage()
  page.setDefaultTimeout(5000)
  await page.setContent('<div data-hatch-composer-root aria-busy="true">a.png</div>')
  await page.evaluate(()=>{
    const root=document.querySelector('div')
    setTimeout(()=>root.append(' b.pdf'),80)
    setTimeout(()=>root.removeAttribute('aria-busy'),260)
  })
  await waitFiles(page,[{name:'a.png'},{name:'b.pdf'}])
  assert.equal(await page.locator('div').getAttribute('aria-busy'),null)
  let payload
  const driver={
    status:async()=>({loggedIn:true}),
    readChat:async()=>({threadUrl:'thread',messages:payload?[{role:'user',text:'upload.md\nText\n나:\n\n'+payload.prompt},{role:'assistant',text:'성공'}]:[{role:'assistant',text:'ready'}]}),
    chat:async(text,{files})=>{payload=files;payload.prompt=text;return {reply:'성공',threadUrl:'thread'}}
  }
  const server=app(async()=>driver,null,async()=>{})
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  await page.goto('http://127.0.0.1:'+server.address().port)
  await page.waitForSelector('#send:enabled')
  const image=await page.screenshot()
  await page.setInputFiles('input[type=file]',[
    {name:'화면.png',mimeType:'image/png',buffer:image},
    {name:'기록.txt',mimeType:'text/plain',buffer:Buffer.from('기록')}
  ])
  const draft='줄바꿈\n'.repeat(1800)
  await page.locator('form textarea').evaluate((el,v)=>el.value=v,draft)
  await page.click('#send')
  await page.getByText('성공',{exact:true}).waitFor()
  await page.waitForFunction(()=>document.querySelector('.mine img')?.naturalWidth>0)
  await page.click('#history')
  await page.waitForFunction(()=>document.querySelector('.mine img')?.naturalWidth>0&&document.querySelector('.mine span')?.textContent.includes('.md'))
  assert.equal(payload.length,3)
  assert.deepEqual(payload[0].buffer,image)
  assert.equal(payload[1].buffer.toString(),'기록')
  assert.equal(payload[2].buffer.toString(),draft)
  assert.equal(await page.locator('#museFiles button').count(),0)
})
