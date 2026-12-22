const {chromium}=require('playwright'),assert=require('node:assert/strict')
;(async()=>{
const f=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()})
const b=await chromium.launch({args:['--disable-gpu']})
try{
 const p=await b.newPage({viewport:{width:1200,height:840}})
 const errors=[]
 p.on('pageerror',e=>{console.log(e.message);errors.push(e.message)})
 p.setDefaultTimeout(15000)
 await p.goto(f.url+'/#home')
 await p.waitForFunction(()=>booted)
 await p.evaluate(()=>{applyNavEffect('full');applyTheme('light');applyStyle('sakuga');hubMotion.setMotion('standard');hubVfx.setLevel('vivid')})
 await p.waitForFunction(()=>customElements.get('sakuga-dial')&&window.hubSakuga?.enabled())
 await p.evaluate(()=>select({kind:'term',id:'2'},'chat',true))
 const toggle=id=>p.click('[data-dock-toggle='+id+']')
 const open=p.locator('.bar-dock-seg .on')
 for(const [id,ends] of [['term',1],['code',1],['windows',1],['chat',2]]){
   await toggle(id)
   await p.waitForTimeout(330)
   const faces=await open.evaluateAll(btns=>btns.map(b=>{
     const face=getComputedStyle(b,'::after')
     return [face.right,face.clipPath.startsWith('polygon('),b.getAttribute('aria-pressed'),
       face.left,face.backgroundImage.includes('103deg'),face.backgroundColor]
   }))
   assert.equal(faces.filter(x=>x[0]==='0px').length,ends)
   assert.ok(faces.every(x=>x[1]&&x[2]==='true'))
   assert.equal(faces.filter(x=>x[3]==='0px').length,ends)
   assert.equal(faces.filter(x=>x[4]).length,ends)
   assert.equal(new Set(faces.map(x=>x[5])).size,2)
   assert.equal(await p.locator('.bar-dock-seg .on.is-focused').count(),1)
 }
 await p.evaluate(()=>{
   const input=document.createElement('textarea')
   input.dataset.chatPrompt=''
   input.value='AB'
   document.body.append(input)
   input.focus()
   window.deletionEffects=0
   hubSakuga.typing=()=>deletionEffects++
 })
 await p.keyboard.press('Backspace')
 await p.waitForTimeout(150)
 assert.deepEqual(await p.evaluate(()=>[document.activeElement.value,deletionEffects]),['A',0])
 const radii=await p.evaluate(()=>{
   const fx=SakugaFX
   fx.paused=true
   fx.advance(2)
   hubSakuga.copied({x:600,y:420})
   const ctx=document.querySelector('canvas.sakuga-fx').getContext('2d')
   return [3,14,40].map(n=>{
     for(let i=0;i<n;i++)fx.advance(1/60)
     const a=ctx.getImageData(440,260,320,320).data
     let r=0
     for(let j=0;j<320*320;j++)if(a[j*4+3]>50)
       r=Math.max(r,Math.hypot(j%320-160,Math.floor(j/320)-160))
     return r
   })
 })
 console.log('Burst radii',radii)
 assert.ok(radii[1]>radii[0]+12 && radii[2]===0)
 console.log('PASS dock grouping, Backspace and burst spread')
 assert.deepEqual(errors,[])
}finally{await b.close();await f.close()}})()
