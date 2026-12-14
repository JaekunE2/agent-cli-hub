import {randomBytes} from 'node:crypto'
import {homedir} from 'node:os'
import {join} from 'node:path'
import {mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs'

const dir=join(homedir(),'.agent-cli-hub','muse-dots')
export function restartControl(server,release,root=dir){
  const instance=randomBytes(12).toString('hex')
  const secret=randomBytes(32).toString('hex')
  const file=join(root,'restart-'+instance)
  mkdirSync(root,{recursive:true,mode:0o700})
  writeFileSync(file,secret,{mode:0o600,flag:'wx'})
  server.once('close',()=>rmSync(file,{force:true}))
  server.instance=instance
  server.restart=async(req,json)=>{
    if(req.headers.origin||req.headers['sec-fetch-mode']==='navigate'||req.headers['x-muse-restart']!==secret)
      return json({},403)
    req.resume()
    if(await release()===false)return json({visible:true},409)
    rmSync(file,{force:true})
    server.close()
    json({released:instance})
  }
}

export async function requestRestart(base,instance,root=dir){
  if(!/^[0-9a-f]{24}$/.test(instance))
    throw Error('현재 구버전은 재시작 기능이 없습니다. 기존 Muse 서버를 한 번 수동 종료한 뒤 앱 시작을 누르세요.')
  const file=join(root,'restart-'+instance)
  const response=await fetch(base+'/restart',{method:'POST',redirect:'error',
    headers:{'content-type':'application/json','x-muse-dots':'1','x-muse-restart':readFileSync(file,'utf8')},
    body:'{}',signal:AbortSignal.timeout(15000)})
  if(response.status===409){
    if((await response.json()).visible)throw Error('Muse 전용 Chrome 창을 닫은 뒤 다시 시도하세요.')
    throw Error('Muse 작업이 끝난 뒤 다시 시도하세요.')
  }
  if(!response.ok||(await response.json()).released!==instance)throw Error('Muse 재시작 요청을 확인할 수 없습니다.')
}
