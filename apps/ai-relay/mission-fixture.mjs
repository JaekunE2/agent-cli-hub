import {missionService} from './mission-service.mjs'
import {mkdtempSync,readFileSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

export function scenario(t){
  const root=mkdtempSync(join(tmpdir(),'relay-goals-'))
  const term={agent:'codex',status:'idle',id:'11',exited:null,startedAt:50,sessionId:'one',lastInputAt:1}
  const start={op:'start',goal:'재고 변화를 추적해 줘',scope:'허용된 폴더만 확인',sid:'one',key:'11:50'}
  const policy={mode:'auto',allowedAgents:['codex']}
  const messages=[],sent=[]
  let time=Date.now(),service
  async function api(path,body){
    if(path==='overview')return {terms:[term]}
    if(path==='delegation/config')return {config:{relay:policy}}
    if(path==='transcript?id=one&limit=180')return {messages}
    if(path!=='term/send')throw Error('unexpected API')
    sent.push(body)
    term.lastInputAt++
    messages.push({role:'user',text:body.text})
    if(policy.lost)throw Error('lost')
    return {ok:true}
  }
  const boot=()=>{
    service?.stop()
    service=missionService(root,api,()=>time)
  }
  boot()
  t.after(()=>{
    service.stop()
    rmSync(root,{recursive:true,force:true})
  })
  return {term,start,policy,sent,messages,boot,api,
    restore:()=>service.restore(),
    json:()=>readFileSync(join(root,'mission.json'),'utf8'),
    get state(){return service.action()},
    tick(ms=11000){time+=ms;return service.tick()},
    action(v){return service.action(typeof v==='string'?{...service.action(),op:v}:v)},
    answer(stage='진행',evidence='기존 목록 확인'){
      messages.push({role:'assistant',text:'근거 '+evidence+'\n다음 재고 확인\n릴레이 '+stage})
    }}
}
