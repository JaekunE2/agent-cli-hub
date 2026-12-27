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
 const prompt=p.locator('[data-chat-prompt]:visible').first()
 await prompt.fill('AB')
 await p.evaluate(()=>{
   SakugaFX.paused=true
   SakugaFX.advance(2)
 })
 await prompt.press('Backspace')
 assert.equal(await prompt.inputValue(),'A')
 const flash=await prompt.evaluate(async el=>{
   await new Promise(requestAnimationFrame)
   const {x,y}=hubSakuga.caret(el)
   const ctx=document.querySelector('canvas.sakuga-fx').getContext('2d')
   return [.11,.25].map(dt=>{
     SakugaFX.advance(dt)
     const pixels=ctx.getImageData(Math.round(x)-12,Math.round(y)-16,24,24).data
     const arms=[false,false,false,false]
     for(let i=0;i<576;i++) if(pixels[i*4+3]>60){
       const dx=i%24-12,dy=Math.floor(i/24)-12
       if(Math.abs(dx)<=2 && Math.abs(dy)>5) arms[dy<0?0:1]=true
       if(Math.abs(dy)<=2 && Math.abs(dx)>4) arms[dx<0?2:3]=true
     }
     return arms.filter(Boolean).length
   })
 })
 assert.deepEqual(flash,[4,0],'Backspace shows a four-point flash at the caret, then clears it')
 await p.evaluate(()=>{SakugaFX.paused=false})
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
