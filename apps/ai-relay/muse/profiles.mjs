import {waitFiles} from './files.mjs'
import {createHash} from 'node:crypto'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {existsSync} from 'node:fs'
import {connection} from './connection.mjs'
import {recovery} from './recovery.mjs'

const profiles=new Map()
export function session(background,interactive,stored){
  let active=background,loggedIn=false
  const status=async()=>{
    if(!active.isRunning()){
      active=background
      loggedIn=false
      if(!stored())return {loggedIn:false}
      await background.launch()
    }
    const result=await active.status()
    loggedIn=result.loggedIn
    return result
  }
  const link=wait=>connection(active.page,wait)
  const maintain=recovery(link,async()=>{
    const page=active.page
    // relayContext rejects drafts, an active response and non-Muse origins.
    try{await active.relayContext()}
    catch{return '작성 중인 내용과 진행 중인 응답을 보호하기 위해 자동 연결을 보류했습니다.'}
    const current=await link()
    if(current.connected||current.opening)return
    if(active!==background&&await page.evaluate(()=>document.hasFocus()||
      !!document.querySelector('[role="dialog"],[data-hatch-composer-approval-stack]')||
      [...document.querySelectorAll('input[type=file]')].some(input=>input.files?.length)))
      return 'Muse 창에서 작업 중이라 자동 연결을 보류했습니다.'
    await page.reload({waitUntil:'domcontentloaded',timeout:15000})
  })
  return {
    status,
    connection:link,
    maintain:()=>loggedIn&&active.isRunning()?maintain():link(),
    async reconnect(){
      if(!active.isRunning())return
      const p=active.page
      if(active!==background){
        await p.bringToFront()
        return '열린 Muse 창에서 작성 중인 내용을 확인한 후 새로고침하세요.'
      }
      if(!active._isAppOrigin(p.url())||(await active.composerText()).trim())
        return '기존 입력을 보호하기 위해 새로고침하지 않았습니다.'
      await p.reload({waitUntil:'domcontentloaded',timeout:15000})
    },
    async login(timeout){
      if(background.isRunning())await background.close()
      active=await interactive()
      if(!active.isRunning())await active.launch()
      await active.page.bringToFront()
      const result=await active.login(timeout)
      loggedIn=result.loggedIn
      return result
    },
    listChats:()=>active.listChats(),
    newChat:()=>active.newChat(),
    async openChat(i){
      const page=active.page
      const last=await page.locator('[data-message-item]').last().elementHandle({timeout:500}).catch(()=>null)
      try{
        await active.openChat(i)
        if(last)await page.waitForFunction(node=>!node.isConnected,last,{timeout:8000})
      }finally{await last?.dispose()}
    },
    visible:()=>active!==background&&active.isRunning(),
    close:()=>background.isRunning()?background.close():undefined,
    readChat:n=>n===2?active._readChat(2,15000,8000):active.readChat(n),
    async prepareContext(){
      // A cold composer can appear several seconds before the transcript.
      await active.waitForComposer()
      await active._waitBaseline(active.page,{evaluateCalls:0})
    },
    context:()=>active.relayContext(),
    async recoveryPair(){
      const {threadUrl,messages}=await active._readChat(5,40000,8000)
      const before=[active._statusCache?.viewerId,threadUrl,messages.slice(0,-2)]
      const previous=createHash('sha256').update(JSON.stringify(before)).digest('hex')
      const approval=await active.page.locator('[data-hatch-composer-approval-stack]').first().isVisible()
      return {previous,approval,messages:messages.slice(-2)}
    },
    chat:(text,opts)=>!opts?.files?.length?active.chat(text,opts):active.chat(text,{...opts,
      beforeFill:async()=>{
        await waitFiles(active.page,opts.files).catch(e=>{throw Object.assign(e,{attachment:true})})
        await opts.beforeFill?.()
      }
    })
  }
}
export async function maintainProfiles(){
  for(const driver of profiles.values())await driver.maintain()
}
export async function releaseProfiles(){
  if([...profiles.values()].some(session=>session.visible()))return false
  await Promise.all([...profiles.values()].map(session=>session.close()))
  profiles.clear()
}
export async function profile(id){
  if(![1,2,3].includes(id)) throw Error()
  if(!profiles.has(id)){
    const dir=join(homedir(),'.agent-cli-hub','muse-dots',id===1?'chrome':'chrome-'+id)
    async function load(headless){
      delete process.env.MUSE_CDP
      Object.assign(process.env,{MUSE_URL:'https://muse.ai/',MUSE_HEADLESS:headless,
        MUSE_CHANNEL:'chrome',MUSE_DEFAULT_CHAT:'',MUSE_PROFILE_DIR:dir})
      return (await import('./muse-driver.mjs?profile='+id+'&headless='+headless)).driver
    }
    profiles.set(id,session(await load('1'),()=>load('0'),()=>existsSync(join(dir,'Default'))))
  }
  return profiles.get(id)
}
