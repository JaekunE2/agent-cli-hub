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
  await p.click('#lock')
  await p.locator('#login').waitFor()
  await apply({...settings,dots:false})
  await p.fill('input',value)
  await p.click('#login button')
  await p.locator('#chat').waitFor()
  assert.deepEqual(await p.locator('[role=tab]').allTextContents(),['Muse'])
}
