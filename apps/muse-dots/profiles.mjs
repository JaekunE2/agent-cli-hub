import {homedir} from 'node:os'
import {join} from 'node:path'
import {existsSync} from 'node:fs'

const profiles=new Map()
export function session(background,interactive,stored){
  const status=async()=>{
    if(!background.isRunning()){
      if(!stored())return {loggedIn:false}
      await background.launch()
    }
    return background.status()
  }
  return {
    status,
    async login(timeout){
      const current=await status()
      if(current.loggedIn)return current
      if(background.isRunning())await background.close()
      const visible=await interactive()
      try{
        if(!(await visible.login(timeout)).loggedIn)return {loggedIn:false}
      }finally{await visible.close()}
      return status()
    },
    listChats:()=>background.listChats(),
    newChat:()=>background.newChat(),
    async openChat(i){
      const page=background.page
      const last=await page.locator('[data-message-item]').last().elementHandle({timeout:500}).catch(()=>null)
      try{
        await background.openChat(i)
        if(last)await page.waitForFunction(node=>!node.isConnected,last,{timeout:8000})
      }finally{await last?.dispose()}
    },
    close:()=>background.isRunning()?background.close():undefined,
    readChat:n=>background.readChat(n),
    context:()=>background.relayContext(),
    chat:(text,opts)=>background.chat(text,opts)
  }
}
export async function releaseProfiles(){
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
