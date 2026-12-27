import {hub} from './config.mjs'
import {spawn} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'
import {existsSync,readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
async function ready(){
  try {
    const res=await fetch('http://127.0.0.1:4792/health',{signal:AbortSignal.timeout(800)})
    const state=await res.json()
    if(state.id==='ai-relay'&&state.integrated&&state.engine==='conversation'&&state.hub===hub)return true
  }catch(e){if(e.cause?.code==='ECONNREFUSED')return false}
  throw Error('기존 AI Relay 또는 4792 포트 사용 상태를 확인하세요.')
}
if (!await ready()){
  const driver=new URL('muse/muse-driver.mjs',import.meta.url)
  const old='fb1d104be199fff864be87b3684b60c5f8d838b190a744aef3a53b5db0900fb5'
  if(!existsSync(driver)||!existsSync(new URL('muse/node_modules/playwright-core/index.mjs',import.meta.url))||
      createHash('sha256').update(readFileSync(driver)).digest('hex')===old)
    await import('./muse/setup.mjs')
  const child=spawn(process.execPath,['server.mjs'],{
    cwd:import.meta.dirname,windowsHide:true,detached:true,stdio:'ignore'
  })
  child.unref()
  for(let i=0;i<30 && child.exitCode===null && !await ready();i++) await delay(200)
  if (!await ready()) throw Error('AI Relay 시작 실패 · 기존 Muse 또는 Dots 릴레이가 4791, 4789 포트를 사용 중인지 확인하세요.')
}
console.log('AI Relay 준비 완료')
