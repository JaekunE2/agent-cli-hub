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
      await p.evaluate(()=>select({kind:'term',id:'1'},'chat'))
      const pick=p.locator('[data-cooperate]:visible').first()
      await pick.selectOption('auto')
      assert(await pick.evaluate(e=>e.parentNode.scrollWidth<=e.parentNode.clientWidth+1))
      const input=p.locator('[data-chat-prompt]:visible').first()
      await input.fill('독립 검토')
      await Promise.all([p.waitForResponse(r=>r.url().endsWith('/api/term/send')),input.press('Enter')])
      assert.equal(sends.at(-1).cooperate,'auto')
      assert.equal(await pick.inputValue(),'')
      const busy=await p.evaluate(()=>{
        HUB_DIRECT_CLI.setRemoteCalls('term:1',[{id:'dc-coop-a',jobId:'a',termId:'1',cooperation:true,status:'running',agent:'codex'}])
        return HUB_DIRECT_CLI.hasRunning('','1')
      })
      assert.equal(busy,false)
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
