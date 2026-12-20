const {chromium}=require('playwright'), assert=require('node:assert/strict');
(async()=>{
 const app=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()})
 const b=await chromium.launch({args:['--disable-gpu']})
 try{
 for(const width of [320,1200]){
   const p=await b.newPage({viewport:{width,height:850}})
   p.setDefaultTimeout(4200)
   const errors=[]
   p.on('pageerror',e=>errors.push(e.message))
   await p.goto(app.url+'/?open=appearance')
   await p.selectOption('#hubTheme',width===320?'light':'dark')
   await p.selectOption('#hubStyle','sakuga')
   await p.waitForFunction(()=>window.hubSakuga?.enabled())
   const field=p.locator('#hubTheme')
   await field.click()
   await p.waitForTimeout(360)
   assert(await field.evaluate(e=>e.matches(':open') && getComputedStyle(e).appearance==='base-select'
     && getComputedStyle(e,'::picker(select)').borderTopWidth==='2px'
     && getComputedStyle(e.closest('section')).boxShadow!=='none'))
   await p.keyboard.press('End')
   await p.keyboard.press('Enter')
   assert.equal(await field.inputValue(),'black')
   await p.evaluate(()=>{
     const f=document.createElement('iframe')
     f.srcdoc='<select><option>선택</option></select>'
     document.querySelector('#view').append(f)
   })
   await p.waitForFunction(()=>Array.from(document.querySelectorAll('#view iframe')).some(f=>{
     const el=f.contentDocument?.querySelector('select')
     return el && f.contentWindow.getComputedStyle(el).appearance==='base-select'
   }))
   await p.locator('#sgDelegation button').press('Enter')
   await p.locator('.settings-advanced summary').press('Enter')
   await p.waitForTimeout(350)
   assert(await p.locator('#delegationSettings').evaluate(e=>e.scrollWidth<=e.clientWidth))
   await p.selectOption('#hubStyle','default')
   assert.notEqual(await field.evaluate(e=>getComputedStyle(e).appearance),'base-select')
   assert.deepEqual(errors,[])
   console.log('PASS Sakuga selects',width)
   await p.close()
 }
 }finally{await b.close();await app.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
