import {join} from 'node:path'
import {readFileSync,writeFileSync,renameSync} from 'node:fs'
import {saveWithRetry} from './checkpoint.mjs'
import {missionRunner} from './integrated-board.js'

// Keep only session/receipt identifiers, fingerprints and wake-up state.
export function missionService(root,api,now){
  const path=join(root,'mission.json')
  function read(){
    try{
      const job=JSON.parse(readFileSync(path,'utf8'))
      if(job===null||job?.id&&job.key&&job.sid&&job.digest&&job.sentAt)return job
    }catch(e){if(e.code==='ENOENT')return null}
    throw Error('지속 관리 기록을 확인하세요. 자동 전송을 중단했습니다.')
  }
  function write(job){
    saveWithRetry(()=>writeFileSync(path+'.tmp',JSON.stringify(job),{flush:true,mode:0o600}))
    saveWithRetry(()=>renameSync(path+'.tmp',path))
  }
  const runner=missionRunner({read,write,api,now})
  let timer,pending
  function schedule(){
    clearTimeout(timer)
    let job
    try{job=read()}catch{return}
    if(!job||job.paused)return
    const wait=Math.min(60000,Math.max(10000,(job.nextAt||0)-Date.now()))
    timer=setTimeout(()=>tick().catch(()=>{}),wait)
    timer.unref()
  }
  async function exclusive(fn){
    if(pending)throw Error('상태를 확인하고 있습니다. 잠시 후 다시 눌러 주세요.')
    try{
      pending=fn()
      return await pending
    }finally{pending=null;schedule()}
  }
  const tick=()=>exclusive(runner.tick)
  const action=v=>v?.op?exclusive(()=>runner.act(v)):runner.state()
  return {action,tick,schedule,restore:runner.restore,stop:()=>clearTimeout(timer)}
}
