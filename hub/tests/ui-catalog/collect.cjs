const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright')
const dir=path.resolve(process.argv[2])
const write=(name,data)=>fs.writeFileSync(path.join(dir,name),JSON.stringify(data))
fs.mkdirSync(dir,{recursive:true})
;(async()=>{
  const fixture=await require('../browser-fixture')({list:()=>[],hidden:()=>new Set()})
  const b=await chromium.launch({args:['--disable-gpu']})
  try{
    for(const mode of process.argv.slice(3)){
      const [size,theme]=mode.split('-'),width=+size
      const p=await b.newPage({viewport:{width,height:width>500?900:844},hasTouch:width<500,isMobile:width<500})
      p.setDefaultTimeout(9000)
      const pages=[],errors=new Set()
      p.on('pageerror',e=>errors.add(e.message.slice(0,70)))
      await require('./mock.cjs')(p,fixture.url,theme)
      const examples=await p.evaluate(()=>{
        const picker=document.querySelector('.sk-samples select')
        return [...picker.options].map(o=>{
          picker.value=o.value
          picker.onchange()
          return [o.value,o.text,document.getElementById('skMatch').textContent]
        })
      })
      if(examples.length!==82)throw Error('Missing Sakuga samples')
      write('examples.json',examples)
      const shot=async(name,frame=p)=>{
        await p.mouse.move(0,0)
        await p.waitForTimeout(380)
        const rows=await frame.evaluate(require('./measure.cjs'))
        const pic=await p.screenshot({type:'png',caret:'hide'})
        pages.push({name,width,theme,rows,pic:pic.toString('base64')})
        console.log(mode,name,rows.length)
      }
      try{
        await require('./screens.cjs')(p,shot)
        if(fs.existsSync(path.join(__dirname,'relay.cjs')))await require('./relay.cjs')(p,shot)
      }finally{
        write(mode+'.json',pages)
        console.log('page errors',Array.from(errors))
      }
      await p.close()
    }
  }finally{await b.close();await fixture.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
