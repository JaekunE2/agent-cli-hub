import {spawn} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'
async function ready(){
  try {
    const res=await fetch('http://127.0.0.1:4792/health',{signal:AbortSignal.timeout(800)})
    return (await res.json()).id==='ai-relay'
  } catch {return false}
}
if (!await ready()){
  const child=spawn(process.execPath,['server.mjs'],{
    cwd:import.meta.dirname,windowsHide:true,detached:true,stdio:'ignore'
  })
  child.unref()
  for(let i=0;i<30 && child.exitCode===null && !await ready();i++) await delay(200)
  if (!await ready()) throw Error('4792 포트 사용 여부를 확인하세요.')
}
console.log('AI Relay 준비 완료')
