import {readFileSync,writeFileSync,renameSync} from 'node:fs'
import {join} from 'node:path'

// The checkpoint must be durable before the next network send.
export function saveWithRetry(write){
  for(let n=0;;n++){
    try{return write()}catch(e){
      if(n===4||!['EPERM','EBUSY','EACCES'].includes(e.code))throw e
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,10*2**n)
    }
  }
}

export function checkpoint(root){
  const file=join(root,'conversation.json')
  return {
    load(){
      try{
        const data=JSON.parse(readFileSync(file,'utf8'))
        if(data.version!==1||!/^[a-f0-9]{24}$/.test(data.id)||!Array.isArray(data.log))throw Error()
        return data
      }catch(e){
        if(e.code!=='ENOENT')console.warn('릴레이 저장 기록을 확인할 수 없어 자동 전송을 중단했습니다.')
      }
    },
    save(job){
      // Keep only a completion receipt after the conversation stops.
      const {id,account,status,log}=job
      const data=job.running&&!job.stopping?job:{
        id,account,status,running:false,count:log.length,log:[]
      }
      try{
        const json=JSON.stringify({...data,version:1})
        saveWithRetry(()=>writeFileSync(file+'.tmp',json,{mode:0o600,flush:true}))
        saveWithRetry(()=>renameSync(file+'.tmp',file))
      }catch(e){
        const code=/^E[A-Z]+$/.test(e.code)?' ('+e.code+')':''
        throw Error('릴레이 진행 상태 저장 실패'+code+' · 자동 전송 중단')
      }
    }
  }
}
