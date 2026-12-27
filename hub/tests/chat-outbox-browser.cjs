const {chromium}=require('playwright'),assert=require('node:assert/strict')
;(async()=>{
 const f=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()})
 const b=await chromium.launch({args:['--disable-gpu']})
 try{
  for(const width of [1200,390]){
   const p=await b.newPage({viewport:{width,height:800},isMobile:width<600,hasTouch:width<600})
   p.setDefaultTimeout(8000)
   const writes=[],errors=[]
   p.on('pageerror',e=>{console.log(e.message);errors.push(e.message)})
   let release
   const gate=new Promise(r=>release=r)
   await p.route('**/api/term/send',async r=>{
     const {text,id}=r.request().postDataJSON()
     writes.push([id,text])
     if(text==='first')await gate
     const json=writes.length===2&&width===390?{ok:false,delivery:'not-sent',error:'test rejection'}:{ok:true}
     await r.fulfill({json})
   })
   await p.goto(f.url)
   await p.waitForFunction(()=>booted&&state.terms.length)
   await p.evaluate(()=>select({kind:'term',id:'2'},'chat',true))
   const input=p.locator('[data-chat-prompt]:visible').first(),btn=p.locator('.chat-send-btn:visible').first()
   const firstRequest=p.waitForRequest('**/api/term/send')
   await input.fill('first')
   await input.press('Enter')
   await input.fill('second')
   await btn.click()
   await input.fill('third')
   await input.press('Enter')
   assert.equal(await input.inputValue(),'')
   await firstRequest
   const items=p.locator('.msg-pending .msg-body')
   assert.deepEqual(await items.allTextContents(),['first','second','third'])
   await p.waitForFunction(()=>document.querySelectorAll('.pending-line .ums').length===3)
   assert.deepEqual(writes,[['2','first']])
   await input.fill('draft')
   release()
   if(width===390){
     await p.locator('[data-chat-send-note]').getByText(/test rejection/).waitFor()
     assert.equal(writes.length,2)
     await p.locator('[data-chat-retry]').click()
   }
   await p.waitForFunction(()=>!chatOutboxes.size)
   const expected=width===390?['first','second','second','third']:['first','second','third']
   assert.deepEqual(writes,expected.map(text=>['2',text]))
   assert.equal(await input.inputValue(),'draft')
   assert.deepEqual(errors,[])
   console.log('PASS immediate echo and ordered delivery',width)
  }
 }finally{await b.close();await f.close()}
})()
