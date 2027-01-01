const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright')
const dir=path.resolve(process.argv[2])
const examples=JSON.parse(fs.readFileSync(path.join(dir,'examples.json'),'utf8'))
;(async()=>{
 const b=await chromium.launch({args:['--disable-gpu']})
 try{
  const p=await b.newPage({viewport:{width:370,height:236},reducedMotion:'reduce'})
  const thumbs={},errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  await p.route('**/*',r=>r.abort())
  for(const [id] of examples.filter(([k])=>!k.startsWith('fx-'))){
    await p.goto('about:blank')
    await p.setContent('<style>body{margin:0;display:grid;place-items:center;min-height:100vh;filter:grayscale(1)}main{display:grid;place-items:center}</style><main></main>')
    for(const tag of ['core','controls','preview']){
      const src=fs.readFileSync(path.resolve(__dirname,'../../public/sakuga-'+tag+'.js'),'utf8')
      await p.evaluate(([id,src])=>{
        const el=document.createElement('script')
        el.dataset.sample=id
        el.textContent=src
        document.body.append(el)
      },[id,src])
    }
    await p.waitForTimeout(160)
    thumbs[id]=(await p.screenshot()).toString('base64')
  }
  fs.writeFileSync(path.join(dir,'thumbs.json'),JSON.stringify(thumbs))
  console.log(Object.keys(thumbs).length,'samples',errors.slice(0,3))
  if(errors.length)process.exitCode=1
 }finally{await b.close()}
})()
