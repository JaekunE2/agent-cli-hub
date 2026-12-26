import {chromium} from './muse/node_modules/playwright-core/index.mjs'
import {join} from 'node:path'

export async function managedPage(t,s,server){
  const browser=await chromium.launch({channel:'chrome',args:['--disable-gpu']})
  t.after(()=>browser.close())
  const page=await browser.newPage({viewport:{width:320,height:760}})
  page.setDefaultTimeout(7000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('dialog',dialog=>dialog.accept())
  await page.exposeFunction('api',async(path,opts)=>{
    if(path.startsWith('/api/chat-progress'))return {}
    return s.api(path.slice(5),opts?.body)
  })
  await page.route('**/*',route=>{
    const path=new URL(route.request().url()).pathname
    if(path==='/')return route.fulfill({contentType:'text/html',body:'<body style="margin:0"><iframe style="width:100%;height:740px" src="/app-ai-relay/mock/?integrated"></iframe>'})
    const file=path.split('/').at(-1)
    if(file==='api')return respond(route)
    if(!/^(?:[\w-]+\.(?:css|js|webp))?$/.test(file))return route.abort()
    return route.fulfill({path:join(import.meta.dirname,file==='client.js'?'admin.js':file||'index.html')})
  })
  async function respond(route){
    const {action,value}=route.request().postDataJSON()
    if(action==='mission'){
      if(!server)throw Error('unexpected worker request')
      try{return route.fulfill({json:{job:await (value.restore?s.restore():s.action(value))}})}
      catch(e){return route.fulfill({status:400,json:{error:e.message}})}
    }
    return route.fulfill({json:{config:{},interfaces:[],reviewLimit:10,missionApi:server?1:undefined}})
  }
  await page.goto('http://localhost/')
  const frame=page.frameLocator('iframe').first()
  const el=id=>frame.locator('#mission'+id)
  const open=()=>frame.locator('#flowExecute').click()
  await open()
  await el('Target').selectOption(s.start.key)
  await el('Goal').fill(s.start.goal)
  await el('Watch').check()
  await el('Hint').getByText(server?/화면을 닫아도/:/탭을 열어/).waitFor()
  return {page,el,open,errors}
}
