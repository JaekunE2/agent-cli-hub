const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {chromium}=require('playwright')
const {createFiles}=require('../plugins/pickle/files')
const {execFileSync}=require('node:child_process')

test('Pickle video seeks and Dots retains media on message refresh',async t=>{
  let video
  try{
    video=execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i','color=size=96x64:rate=12:duration=2','-c:v','libvpx','-f','webm','pipe:1'],{windowsHide:true})
  }catch(e){if(e.code==='ENOENT')return t.skip('ffmpeg unavailable');throw e}
  const dir=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'relay-video-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const store=createFiles({dir})
  const f=await store.save(video,{name:'테스트.webm'})
  assert.equal(f.kind,'video')
  const srv=require('node:http').createServer((req,res)=>store.send(res,f.id,{range:req.headers.range}))
  srv.listen(0,'127.0.0.1')
  await require('node:events').once(srv,'listening')
  t.after(()=>srv.close())
  const url='http://127.0.0.1:'+srv.address().port
  const r=await fetch(url,{headers:{range:'bytes=10-49'}})
  assert.equal(r.status,206)
  assert.deepEqual(Buffer.from(await r.arrayBuffer()),video.subarray(10,50))
  const browser=await chromium.launch({channel:'chrome',args:['--disable-gpu']})
  t.after(()=>browser.close())
  const p=await browser.newPage()
  p.setDefaultTimeout(5000)
  await p.setContent('<video muted src="'+url+'"></video>')
  await p.locator('video').evaluate(async v=>{await v.play();v.currentTime=1})
  await p.waitForFunction(()=>document.querySelector('video').currentTime>1)
  let messages=[]
  await p.route('https://fixture.invalid/**',route=>{
    const path=new URL(route.request().url()).pathname
    if(path==='/')return route.fulfill({path:require.resolve('../public/dots-app.html')})
    if(path.endsWith('/send-files'))messages=[{id:'1',from:'user',text:route.request().postDataJSON().message}]
    return route.fulfill({json:{accounts:[{id:'a',hasAuth:true}],dots:[{id:'one',isPrimary:true,name:'Dot'}],ok:true,messages}})
  })
  await p.goto('https://fixture.invalid/')
  await p.waitForSelector('#btnSend:enabled')
  await p.setInputFiles('#fileInput',{name:f.name,mimeType:'video/webm',buffer:video})
  await p.click('#btnSend')
  await p.waitForSelector('#btnSend:enabled')
  await p.evaluate(()=>loadMessages(true,true))
  await p.waitForFunction(()=>document.querySelector('.user video')?.videoWidth===96)
  assert.equal(await p.locator('.user video').count(),1)
})
