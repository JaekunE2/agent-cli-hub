import test from 'node:test'
import assert from 'node:assert/strict'
import {chromium} from './muse/node_modules/playwright-core/index.mjs'
import {join} from 'node:path'

test('기존 세션에 목표를 한 번만 전달하고 상태를 복원한다',async t=>{
  const browser=await chromium.launch({channel:'chrome',args:['--disable-gpu']})
  t.after(()=>browser.close())
  const page=await browser.newPage({viewport:{width:320,height:780}})
  page.setDefaultTimeout(5000)
  const sent=[],errors=[]
  const term={id:'8',title:'검증',agent:'codex',startedAt:80,status:'idle',exited:null}
  let mode='confirm'
  page.on('pageerror',e=>errors.push(e.message))
  page.on('dialog',dialog=>dialog.accept())
  await page.exposeFunction('api',async(path,opts)=>{
    if(path==='/api/overview')return {terms:[term,{...term,id:'9',agent:'claude'}]}
    if(path==='/api/delegation/config')return {config:{mode,allowedAgents:['codex']}}
    if(path==='/api/term/send'){sent.push(opts.body);return {ok:true}}
    if(path.startsWith('/api/chat-progress'))return {enabled:true,currentId:'g'+sent.length,recent:[
      {channel:'goal',requestId:'g'+sent.length,tools:3,status:'running'}]}
    throw Error(path)
  })
  await page.route('**/*',route=>{
    const path=new URL(route.request().url()).pathname
    if(path==='/')return route.fulfill({contentType:'text/html',body:'<iframe style="width:100%;height:740px" src="/app-ai-relay/mock/?integrated"></iframe>'})
    const file=path.split('/').at(-1)
    if(file==='api')return route.fulfill({json:{config:{},interfaces:[],reviewLimit:10}})
    if(!/^(?:[\w-]+\.(?:css|js|webp))?$/.test(file))return route.abort()
    return route.fulfill({path:join(import.meta.dirname,file==='client.js'?'admin.js':file||'index.html')})
  })
  await page.goto('http://localhost/')
  const frame=page.frameLocator('iframe').first()
  const el=id=>frame.locator('#mission'+id)
  await frame.locator('#flowExecute').click()
  await el('Target').selectOption('8:80')
  assert.equal(await el('Target').locator('option').count(),2)
  assert.doesNotMatch(await el('Goal').getAttribute('placeholder'),/판매|정산/)
  await el('Goal').fill('화면 전환 지연을 줄여 줘\n변경 전후 측정')
  await el('Scope').fill('기존 기능 유지')
  for(const [change,message] of [[{status:'busy'},'작업 중'],[{status:'idle',startedAt:81},'변경'],[{startedAt:80,responseKind:'approval'},'대기 중']]){
    Object.assign(term,change)
    await el('Start').click()
    await el('State').getByText(new RegExp(message)).waitFor()
  }
  term.responseKind=''
  mode='off'
  await el('Start').click()
  await el('State').getByText(/허용하세요/).waitFor()
  assert.equal(sent.length,0)
  mode='auto'
  await el('Start').click()
  await el('Pause').waitFor()
  assert(await el('Start').isDisabled())
  assert.equal(sent.length,1)
  assert.match(sent[0].text,/^\/goal +\S[^\r\n\t]*$/)
  assert.doesNotMatch(sent[0].text,/[\r\n\t]/)
  assert.match(sent[0].text,/화면 전환 지연을 줄여 줘 변경 전후 측정.*기존 기능 유지/)
  assert.doesNotMatch(sent[0].text,/판매|매출|주문|입금|정산/)
  assert.equal(sent[0].expectedStartedAt,80)
  await page.reload()
  await frame.locator('#flowExecute').click()
  await el('Progress').getByText(/도구 사용 3회/).waitFor()
  for(const action of ['Pause','Resume','Clear'])await el(action).click()
  await el('State').getByText(/해제 요청/).waitFor()
  assert.deepEqual(sent.slice(1).map(x=>x.text),['/goal pause','/goal resume','/goal clear'])
  assert(sent.every(x=>x.id==='8'&&x.nativeSlash&&x.submit&&!x.queueIfBusy))
  assert.equal(new Set(sent.map(x=>x.deliveryId)).size,4)
  const instructions=sent[0].text.slice(sent[0].text.indexOf('사용자가 지정한 완료 기준'))
  assert.match(instructions,/도출하세요.*검증.*상태 변화/)
  for(const objective of ['새 자료가 생기면 계속 정리해 줘','돈 벌어와']){
    await el('Goal').fill(objective)
    await el('Scope').fill('')
    await el('Start').click()
    await el('Pause').waitFor()
    assert.equal(sent.at(-1).text,'/goal 사용자 목표 '+objective+' '+instructions)
    await el('Clear').click()
    await el('State').getByText(/해제 요청/).waitFor()
  }
  assert.deepEqual(errors,[])
})
