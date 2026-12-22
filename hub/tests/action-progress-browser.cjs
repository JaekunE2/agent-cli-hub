const {chromium}=require('playwright'),assert=require('node:assert/strict')
;(async()=>{
const f=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()})
const b=await chromium.launch({args:['--disable-gpu']})
try{
 const p=await b.newPage({viewport:{width:1200,height:840}})
 const errors=[]
 p.on('pageerror',e=>{console.log(e.message);errors.push(e.message)})
 p.setDefaultTimeout(15000)
 await p.goto(f.url+'/?open=appearance')
 await p.waitForFunction(()=>booted)
 let resume
 const block=new Promise(resolve=>{resume=resolve})
 await p.route('**/api/transcript/fork',async route=>{
   await block
   await route.fulfill({json:{error:'분기 테스트 오류'}})
 })
 await p.evaluate(()=>openBranchDialog({sid:'test',agent:'codex'}))
 const submit=p.locator('#brSubmit')
 await submit.click()
 assert.ok(await submit.isDisabled())
 const label=p.locator('dialog #hubPending')
 await label.waitFor()
 assert.match(await label.innerText(),/대화 분기 생성 처리 중/)
 assert.equal(await submit.getAttribute('aria-busy'),'true')
 await p.waitForFunction(()=>parseInt(document.querySelector('#hubPending time').innerText)>=1)
 resume()
 await label.waitFor({state:'detached'})
 assert.equal(await submit.isDisabled(),false)
 assert.equal(await submit.getAttribute('aria-busy'),null)
 assert.match(await p.locator('dialog .pj-error').innerText(),/분기 테스트 오류/)
 await p.click('[data-br-close]')
 await p.evaluate(()=>{
   const b=document.createElement('button')
   b.textContent='테스트 작업'
   document.body.append(b)
   b.onclick=()=>{
     for(const key of ['doneA','doneB'])trackHubAction('/test',{},()=>new Promise(r=>window[key]=r))
   }
   b.click()
 })
 await p.waitForFunction(()=>document.querySelector('#hubPending')?.innerText.includes('외 1건'))
 await p.evaluate(()=>window.doneB())
 assert.match(await p.locator('#hubPending').innerText(),/테스트 작업 처리 중/)
 await p.evaluate(()=>window.doneA())
 await p.locator('#hubPending').waitFor({state:'detached'})
 await p.evaluate(()=>trackHubAction('/api/overview',{},()=>new Promise(r=>setTimeout(r,550))))
 assert.equal(await p.locator('#hubPending').count(),0)
 console.log('PASS branch delay, retry, concurrent actions and idle polling')
 assert.deepEqual(errors,[])
}finally{await b.close();await f.close()}})()
