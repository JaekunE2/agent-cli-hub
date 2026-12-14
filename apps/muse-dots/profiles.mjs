import {homedir} from 'node:os'
import {join} from 'node:path'
import {existsSync} from 'node:fs'

const profiles=new Map()
export function session(background,interactive,stored){
  let active=background
  const status=async()=>{
    if(!active.isRunning()){
      active=background
      if(!stored())return {loggedIn:false}
      await background.launch()
    }
    return active.status()
  }
  return {
    status,
    async login(timeout){
      if(background.isRunning())await background.close()
      active=await interactive()
      if(!active.isRunning())await active.launch()
      await active.page.bringToFront()
      return active.login(timeout)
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
    readChat:n=>active.readChat(n),
    context:()=>active.relayContext(),
    chat:(text,opts)=>active.chat(text,opts)
  }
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
