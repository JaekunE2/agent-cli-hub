import {join} from 'node:path'
import {homedir} from 'node:os'
import {chromium} from './muse/node_modules/playwright-core/index.mjs'

let page
export async function duet(op,text,stopped){
  if(op==='connect'&&(!page||page.isClosed())){
    const dir=join(homedir(),'.agent-cli-hub','apps','ai-relay','duet-browser')
    const ctx=await chromium.launchPersistentContext(dir,{channel:'chrome',headless:false,args:['--disable-gpu']})
    page=ctx.pages()[0]||await ctx.newPage()
    await page.goto('https://claude.ai/duet',{waitUntil:'domcontentloaded'})
  }
  if(!page||page.isClosed())throw Error('연결을 눌러 전용 Chrome에서 Claude Duet에 로그인하세요.')
  if(op==='connect')await page.bringToFront()
  return drive(page,op,text,stopped)
}

export async function drive(p,op,text,stopped){
  function verify(){
    if(!/^https:\/\/claude\.ai\/duet(?:[/?#]|$)/.test(p.url()))throw Error('전용 Chrome에서 로그인 후 Duet 대화를 여세요.')
  }
  verify()
  const input=p.locator('main [contenteditable=true]:visible, main textarea:visible, [contenteditable=true][role=textbox]:visible, textarea:visible')
  await input.first().waitFor({timeout:5000}).catch(()=>{})
  if(await input.count()!==1)throw Error('대화 입력창이 하나만 보이도록 Duet을 열고 다시 연결하세요.')
  if(op==='connect')return
  if(await input.evaluate(e=>(e.value??e.innerText).trim()))throw Error('작성 중인 초안을 먼저 확인하세요.')
  const messages=p.locator('[data-is-streaming], [data-testid="assistant-message"], [data-message-author-role="assistant"], .font-claude-response')
  const last=async()=>((await messages.allInnerTexts()).at(-1)||'').trim()
  const before=await last()
  const url=p.url()
  verify()
  if(stopped())throw Error('중지')
  await input.fill(text,{timeout:4000})
  if(p.url()!==url||stopped())throw Error('대화 변경 또는 중지로 전송하지 않았습니다.')
  await input.press('Enter',{timeout:4000})
  let previous,stable=0
  for(let i=0;i<180&&!stopped();i++){
    await p.waitForTimeout(1000)
    verify()
    if(p.url()!==url&&!/^https:\/\/claude\.ai\/duet\/?$/.test(url))break
    const reply=await last()
    if(reply&&reply!==text&&reply!==before&&previous===reply&&!await p.locator('[data-is-streaming=true],button[aria-label*="Stop"],button[aria-label*="중지"]').count()){
      if(++stable>=3)return reply
    }else stable=0
    previous=reply
  }
  throw Error('응답을 확인하지 못했습니다. 재전송 전에 Duet을 확인하세요.')
}
