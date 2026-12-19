import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {chromium} from './muse/node_modules/playwright-core/index.mjs'
import {controller} from './control.mjs'
import {defaults,validate} from './config.mjs'
import {handler} from './http.mjs'

test('검토 한도는 1~30의 정수만 허용한다',()=>{
  for(const continuousReviews of [0,31,2.5,'10',null])
    assert.throws(()=>validate({...defaults,continuousReviews}),/검토 횟수/)
})

test('공통 설정에서 이전 설정을 불러와 횟수를 저장하고 다시 연다',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'relay-review-'))
  const {continuousReviews,...legacy}=defaults
  writeFileSync(join(dir,'settings.json'),JSON.stringify({config:legacy}))
  const server=createServer(handler(false,await controller(dir))).listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.close();rmSync(dir,{recursive:true,force:true})})
  const browser=await chromium.launch({channel:'chrome',args:['--disable-gpu']})
  t.after(()=>browser.close())
  const p=await browser.newPage({viewport:{width:320,height:540}})
  p.setDefaultTimeout(5000)
  await p.goto('http://127.0.0.1:'+server.address().port+'/?settings&compact')
  const input=p.locator('#continuousReviews')
  await p.waitForFunction(()=>document.querySelector('#continuousReviews').value==='10')
  assert.match(await p.locator('#reviewCost').innerText(),/21개/)
  assert.equal(await p.locator('#commonPrefs').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true)
  await input.fill('0')
  assert.equal(await input.evaluate(el=>el.checkValidity()),false)
  await input.fill('3')
  assert.match(await p.locator('#reviewCost').innerText(),/7개/)
  await p.getByRole('button',{name:'설정 적용'}).click()
  await p.waitForFunction(()=>document.getElementById('result').textContent!=='처리 중…')
  assert.equal(await p.locator('#result').innerText(),'설정을 적용했습니다.')
  await p.reload()
  await p.waitForFunction(()=>document.querySelector('#continuousReviews').value==='3')
  const state=await (await controller(dir))({action:'state'})
  assert.equal(state.config.continuousReviews,3)
  assert.equal(state.active,false)
})
