import {spawn} from 'node:child_process'
import {setTimeout as delay} from 'node:timers/promises'
import {requestRestart} from './restart.mjs'

const base='http://127.0.0.1:4791'
async function health(){
  try{
    const res=await fetch(base+'/health',{redirect:'error',signal:AbortSignal.timeout(1000)})
    const state=await res.json()
    if(state.id==='muse-dots'&&state.ok)return state
  }catch(e){
    if(e.cause?.code==='ECONNREFUSED')return null
  }
  throw Error('4791 포트의 Muse 서버를 확인할 수 없습니다.')
}
const previous=await health()
const restart=process.argv.includes('--restart')
if(previous&&restart){
  await import('./server.mjs')
  await requestRestart(base,previous.instance)
}
if(!previous||restart){
  const child=spawn(process.execPath,['server.mjs'],{
    cwd:import.meta.dirname,windowsHide:true,detached:true,stdio:'ignore'
  })
  child.unref()
  let next
  for(let i=0;i<40&&child.exitCode===null;i++){
    await delay(200)
    next=await health()
    if(next?.instance&&next.instance!==previous?.instance)break
  }
  if(!next?.instance||next.instance===previous?.instance)throw Error('최초 준비 및 4791 포트 사용 여부를 확인하세요.')
}
console.log(previous&&restart?'Muse 재시작 완료':'Muse 준비 완료')
