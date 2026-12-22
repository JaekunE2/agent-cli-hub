const {chromium}=require('playwright'),assert=require('node:assert/strict')
;(async()=>{
const f=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()})
const b=await chromium.launch({args:['--disable-gpu']})
try{
 const p=await b.newPage({viewport:{width:1200,height:840}})
 const errors=[]
 p.on('pageerror',e=>{errors.push(e.message)})
 p.setDefaultTimeout(15000)
 await p.goto(f.url+'/?open=appearance')
 await p.waitForFunction(()=>booted)
 await p.evaluate(()=>{applyNavEffect('full');applyTheme('light');applyStyle('sakuga');hubMotion.setMotion('standard');hubVfx.setLevel('vivid')})
 await p.waitForFunction(()=>customElements.get('sakuga-dial')&&window.hubSakuga?.enabled())
 const usage=p.locator('#homeStats .h-stat-usage')
 const row=p.locator('#side .srow.sel[data-key="term:2"]').first()
 await p.evaluate(()=>select({kind:'home'}))
 await p.waitForTimeout(480)
 const fill=async n=>p.evaluate(n=>{
   state.agySwapAccounts=Array.from({length:5},()=>({groups:[{fiveH:100-n}]}))
   updateHomeWidget('homeStats',homeStatsHTML())
 },n)
 const session=async()=>{
   await p.evaluate(()=>{
     state.sessionGroups={groups:[{id:'g',name:'Agent Cli Hub',color:'var(--accent)'}],assignments:{'term:2':'g','term:1':'g'}}
     select({kind:'term',id:'2'},'chat',true)
     renderSide()
   })
   await row.waitFor()
 }
 const slash=async el=>{
   const [img,size]=await el.evaluate(e=>[getComputedStyle(e,'::after').backgroundImage,getComputedStyle(e,'::after').backgroundSize])
   assert.match(img,/103deg/)
   assert.match(size.split(',')[1],/28px /)
 }
 for(const n of [1,20,65]){
   await fill(n)
   await p.waitForFunction(n=>document.querySelector('.h-stat-usage .h-stat-val')?.textContent.trim()===n+'%',n)
   await usage.hover()
   await slash(usage)
   assert.ok(await usage.evaluate(e=>{
     const color=s=>getComputedStyle(e.querySelector(s)).color
     return color('.h-stat-val')===color('.h-stat-title') &&
       color('.h-stat-val')!==getComputedStyle(e,'::after').backgroundColor &&
       getComputedStyle(e,'::after').clipPath.startsWith('polygon(')
   }), 'quota '+n)
   await p.mouse.move(350,50)
 }
 await session()
 const height=await row.evaluate(e=>e.offsetHeight)
 const check=async()=>{
   await slash(row)
   assert.ok(await row.evaluate((e,h)=>{
     const title=e.querySelector('.srow-t')
     return e.offsetHeight===h && title.clientWidth>=title.scrollWidth &&
       getComputedStyle(title).color!==getComputedStyle(e,'::after').backgroundColor &&
       ['::before','::after'].every(k=>getComputedStyle(e,k).zIndex==='-1' && getComputedStyle(e,k).clipPath.startsWith('polygon('))
   },height),'selected session text and layers')
   assert.ok(await row.locator('.side-close-term').isVisible())
 }
 await row.hover()
 await check()
 await p.mouse.move(350,50)
 await p.keyboard.press('Tab')
 await row.locator('.srow-open').focus()
 await check()
 console.log('PASS quota, selected session hover and keyboard focus')
 assert.deepEqual(errors,[])
}finally{await b.close();await f.close()}})()
