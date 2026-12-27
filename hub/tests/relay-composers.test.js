const {chromium}=require('playwright')
const test=require('node:test')
const assert=require('node:assert/strict')
const files=['사진.png','문서.pdf'].map((name,i)=>({name,mimeType:i?'application/pdf':'image/png',buffer:Buffer.from([0,255,i])}))
const draft='원문 😀'.repeat(1100)+'\n마지막'
for(const dot of [true,false])test((dot?'Dots':'Muse')+' multi-select, remove, retry',async t=>{
  const browser=await chromium.launch({channel:'chrome',args:['--disable-gpu']})
  t.after(()=>browser.close())
  const page=await browser.newPage({viewport:{width:360,height:650}})
  page.setDefaultTimeout(4500)
  let sent
  await page.route('**/*',r=>{
    const req=r.request(),path=new URL(req.url()).pathname
    if(path==='/')return r.fulfill({path:require.resolve(dot?'../public/dots-app.html':'../../apps/ai-relay/muse/index.html')})
    if(['/ui.js','/sessions.js','/style.css'].includes(path))return r.fulfill({path:require.resolve('../../apps/ai-relay/muse'+path)})
    if(path===(dot?'/api/dots/send-files':'/chat')){
      sent=req.postDataJSON()
      return r.fulfill({status:503,json:{error:'offline'}})
    }
    return r.fulfill({json:{accounts:[{id:'a',hasAuth:true}],dots:[{id:'one',isPrimary:true,name:'Dot'}],ok:true,ready:true,messages:[]}})
  })
  await page.goto('http://localhost/')
  const input=page.locator(dot?'#msgInput':'form textarea')
  const picker=page.locator('input[type=file]')
  const chips=page.locator(dot?'[data-clear=file]':'#museFiles button')
  await page.waitForSelector(dot?'#btnSend:enabled':'#send:enabled')
  await picker.setInputFiles(files)
  assert.equal(await chips.count(),2)
  await chips.last().click()
  await picker.setInputFiles(files[1])
  await input.evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input'))},draft)
  await page.click(dot?'#btnSend':'#send')
  await page.getByText(/offline/).first().waitFor()
  assert.equal(await input.inputValue(),draft)
  assert.equal(await chips.count(),2)
  for(const [i,f] of files.entries()){
    assert.equal(sent.files[i].name,f.name)
    assert.equal(sent.files[i].buffer,f.buffer.toString('base64'))
  }
  if(dot)assert.equal(Buffer.from(sent.files[2].buffer,'base64').toString(),draft)
  else assert.equal(sent.text,draft)
})
