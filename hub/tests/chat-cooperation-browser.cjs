'use strict'
const assert=require('node:assert/strict')
const {chromium}=require('playwright')
const fixture=require('./browser-fixture')
;(async()=>{
  const sends=[],errors=[]
  let launches=0
  const app=await fixture({list:()=>[],hidden:()=>new Set()},async(url,req,res)=>{
    if(url.pathname==='/api/term/new')launches++
    if(url.pathname!=='/api/term/send')return false
    let data=''
    for await(const chunk of req)data+=chunk
    sends.push(JSON.parse(data))
    res.writeHead(200,{'content-type':'application/json'}).end('{"ok":true}')
    return true
  })
  const browser=await chromium.launch({args:['--disable-gpu']})
  try{
    for(const width of [320,1200]){
      const p=await browser.newPage({viewport:{width,height:720}})
      p.setDefaultTimeout(5000)
      p.on('pageerror',e=>errors.push(e.message))
      await p.goto(app.url)
      await p.evaluate(()=>select({kind:'term',id:'2'},'chat'))
      const pick=p.locator('[data-cooperate]').first()
      if(width===320){
        await p.locator('[data-chat-tools]:visible').first().click()
        await p.getByText('AI 협업',{exact:true}).click()
        await p.locator('.more-menu').getByText('AGY 검토',{exact:true}).click()
      }else await pick.selectOption('agy')
      await pick.waitFor()
      assert(await pick.evaluate(e=>e.parentNode.scrollWidth<=e.parentNode.clientWidth+1))
      const input=p.locator('[data-chat-prompt]:visible').first()
      await input.fill('독립 검토')
      await Promise.all([p.waitForResponse(r=>r.url().endsWith('/api/term/send')),input.press('Enter')])
      assert.equal(sends.at(-1).cooperate,'agy')
      assert.equal(await pick.inputValue(),'')
      const busy=await p.evaluate(()=>{
        HUB_DIRECT_CLI.setRemoteCalls('term:2',[{id:'dc-coop-a',jobId:'a',termId:'2',cooperation:true,status:'running',agent:'agy'}])
        return HUB_DIRECT_CLI.hasRunning('','2')
      })
      assert.equal(busy,false)
      const html=await p.evaluate(()=>HUB_DIRECT_CLI.renderGroup(['agy','claude'].map(agent=>({
        id:'dc-'+agent,agent,cooperation:true,mainReview:'queued',compareId:'cmp-1',ts:Date.now(),
        status:'done',question:'검토',reply:'완료'
      }))))
      assert.match(html,/주 AI 검토 요청 접수/)
      assert.doesNotMatch(html,/data-direct-apply|data-direct-sel|바로 적용/)
      await input.fill('후속 질문')
      await Promise.all([p.waitForResponse(r=>r.url().endsWith('/api/term/send')),input.press('Enter')])
      assert.equal(sends.at(-1).cooperate,undefined)
      await p.close()
    }
    assert.equal(sends.length,4)
    assert.equal(launches,0)
    assert.deepEqual(errors,[])
    console.log('협업 중 후속 입력, 창 생성 없음, 모바일·데스크톱 통과')
  }finally{await browser.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
