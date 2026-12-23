const {chromium}=require('playwright'), assert=require('node:assert/strict')
;(async()=>{
 const f=await require('./browser-fixture')({list:()=>[],hidden:()=>new Set()})
 const b=await chromium.launch({args:['--disable-gpu']})
 try {
  const p=await b.newPage()
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  p.setDefaultTimeout(6500)
  await p.goto(f.url+'/?open=appearance')
  await p.waitForFunction(()=>booted)
  await p.evaluate(()=>{
    applyStyle('sakuga')
    hubMotion.setMotion('standard')
    applyVfx('vivid')
    const form=document.createElement('form')
    form.id='controls'
    form.innerHTML='<label><input type=checkbox name=x>항목</label><input type=radio name=y><button type=button class="sw on" aria-pressed=true><i></i>상태</button><button class="btn-sm primary">저장</button><select><option>선택</option></select>'
    document.querySelector('#view').prepend(form)
    const frame=document.createElement('iframe')
    frame.srcdoc=form.innerHTML
    form.append(frame)
  })
  await p.waitForFunction(()=>window.hubSakuga?.enabled()&&document.querySelector('#controls .sw sakuga-toggle'))
  const check=p.locator('#controls [name=x]')
  await check.press('Space')
  assert(await check.isChecked())
  await p.waitForFunction(()=>document.querySelector('#controls iframe').contentDocument.getElementById('hubSelectTheme')?.sheet)
  for(const theme of ['light','dark','black']) {
    await p.evaluate(t=>applyTheme(t),theme)
    for(const root of [p.locator('#controls'),p.frameLocator('#controls iframe').locator('body')]){
      const values=await root.evaluate(el=>{
        const style=q=>el.ownerDocument.defaultView.getComputedStyle(el.querySelector(q))
        return [style('[name=x]').appearance,style('[name=y]').appearance,style('.primary').borderRadius,style('select').borderRadius]
      })
      assert.deepEqual(values.slice(0,2),['none','none'])
      assert.equal(values[2],values[3])
    }
  }
  await p.evaluate(()=>applyVfx('off'))
  await p.waitForFunction(()=>!document.querySelector('#controls sakuga-toggle'))
  assert.equal(await check.evaluate(e=>new FormData(e.form).get('x')),'on')
  await p.evaluate(()=>applyStyle('default'))
  assert.notEqual(await check.evaluate(e=>getComputedStyle(e).appearance),'none')
  assert.equal(await p.frameLocator('#controls iframe').locator('#hubSelectTheme').count(),0)
  assert.deepEqual(errors,[])
  console.log('PASS shared controls, frames, themes, keyboard and VFX off')
 } finally {await b.close();await f.close()}
})()
