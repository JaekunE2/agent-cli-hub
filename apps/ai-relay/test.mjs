import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {once} from 'node:events'
import net from 'node:net'
import {controller} from './control.mjs'
import {defaults,local,validate} from './config.mjs'
import {dispatch} from './assistants.mjs'
import {chromium} from '../muse-dots/node_modules/playwright-core/index.mjs'

test('허용된 비서, 주소, 포트만 사용',async()=>{
  for(const port of [7777,4792,-1,65536,1.1])
    assert.throws(()=>validate({...defaults,port}))
  assert.throws(()=>validate({...defaults,address:'0.0.0.0',enabled:true}))
  await assert.rejects(dispatch(defaults,{name:'pickle',action:'history'}))
  await assert.rejects(dispatch({...defaults,muse:false},{name:'muse',action:'history'}))
  assert.equal(await dispatch(defaults,{name:'dots',action:'send',text:'확인'},async()=>true),true)
})

test('HTTPS 인증, 권한 변경, 충돌 복구 및 차단',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'ai-relay-'))
  const api=await controller(dir)
  const occupied=net.createServer().listen(0,local)
  await once(occupied,'listening')
  const probe=net.createServer().listen(0,local)
  await once(probe,'listening')
  const port=probe.address().port
  probe.close()
  t.after(async()=>{
    await api({action:'off'})
    occupied.close()
    rmSync(dir,{recursive:true,force:true})
  })
  const settings={...defaults,mode:'proxy',port,enabled:true}
  const value=randomUUID()
  const apply=s=>api({action:'apply',settings:s,value})
  await assert.rejects(api({action:'apply',settings}))
  assert.ok((await apply(settings)).fingerprint)
  await assert.rejects(apply({...settings,port:occupied.address().port}))
  assert.equal((await api({action:'state'})).config.port,port)
  const browser=await chromium.launch({channel:'chrome',args:['--disable-gpu']})
  try{
    const p=await browser.newPage({ignoreHTTPSErrors:true,viewport:{width:340,height:700}})
    p.setDefaultTimeout(4000)
    await p.goto('https://127.0.0.1:'+port)
    await verifyChat(p,apply,settings,value)
  }finally{await browser.close()}
  assert.equal((await api({action:'off'})).active,false)
  assert.equal((await (await controller(dir))({action:'state'})).config.enabled,false)
})

async function verifyChat(p,apply,settings,value){
  await p.fill('input','bad')
  await p.click('#login button')
  await p.getByText('접속 암호를 확인하세요.').waitFor()
  await p.fill('input',value)
  await p.click('#login button')
  await p.locator('#chat').waitFor()
  assert.deepEqual(await p.locator('[role=tab]').allTextContents(),['Dot','Muse'])
  await p.fill('textarea','Dot 초안')
  await p.getByRole('tab',{name:'Muse'}).click()
  assert.equal(await p.inputValue('textarea'),'')
  await p.getByRole('tab',{name:'Dot'}).click()
  assert.equal(await p.inputValue('textarea'),'Dot 초안')
  await p.getByRole('tab',{name:'Muse'}).click()
  await mockConversation(p)
  await p.click('#lock')
  await p.locator('#login').waitFor()
  await apply({...settings,dots:false})
  await p.fill('input',value)
  await p.click('#login button')
  await p.locator('#chat').waitFor()
  assert.deepEqual(await p.locator('[role=tab]').allTextContents(),['Muse'])
}

async function mockConversation(p){
  const input=p.locator('textarea')
  let release
  const waiting=new Promise(resolve=>{release=resolve})
  const path='**/api'
  const handler=async route=>{
    if(route.request().postDataJSON().action==='history'){
      const tag='[AI Relay abcdef123456]'
      return route.fulfill({json:{messages:[
        {user:true,text:'나:\r\n\r\n'+tag+' 지시문\r\n두 번째 줄\r\n\r\n나 → Muse\r\n@Dots 인사해줘'},
        {user:true,text:tag+' 지시문\n\nDots → Muse\n상대 답변'}
      ]}})
    }
    await waiting
    return route.fulfill({json:{reply:'답변'}})
  }
  await p.route(path,handler)
  try{
    await p.click('#refresh')
    await p.getByText('@Dots 인사해줘',{exact:false}).waitFor()
    assert.doesNotMatch(await p.innerText('#log'),/AI Relay|지시문/)
    const icons=await p.locator('#log b').evaluateAll(rows=>rows.map(label=>[
      label.dataset.assistant||'',getComputedStyle(label,'::after').content!=='none'
    ]))
    assert.deepEqual(icons,[['',false],['dots',true]])
    await input.fill('초안')
    await input.press('ArrowUp')
    assert.equal(await input.inputValue(),'@Dots 인사해줘')
    await input.press('ArrowDown')
    assert.equal(await input.inputValue(),'초안')
    await p.click('#chat .primary')
    await p.locator('#log article').filter({hasText:'초안'}).waitFor()
    release()
    await p.locator('#log article').last().getByText('답변',{exact:false}).waitFor()
    assert.equal(await p.locator('#log article').filter({hasText:'초안'}).count(),1)
  }finally{release();await p.unroute(path,handler)}
}
