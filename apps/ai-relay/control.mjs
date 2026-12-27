import {mkdirSync,existsSync,readFileSync,writeFileSync,renameSync} from 'node:fs'
import {join} from 'node:path'
import {defaults,validate,interfaces,hub} from './config.mjs'
import {gateway,probe} from './gateway.mjs'
import {check} from './assistants.mjs'
import {checkpoint} from './checkpoint.mjs'
import {collaboration} from './team.mjs'
import {password} from './identity.mjs'
import {integrated} from './integrated.mjs'
import {request} from './integrated-agents.mjs'
import {missionService} from './mission-service.mjs'

export async function controller(root,inspect=check,workflowsOnly=false){
  mkdirSync(root,{recursive:true,mode:0o700})
  const path=join(root,'settings.json')
  let {config=defaults,secret}=existsSync(path)?JSON.parse(readFileSync(path,'utf8')):{}
  config={...defaults,...config}
  let team
  const start=()=>team??=collaboration(undefined,checkpoint(root),()=>config.continuousReviews)
  let flow
  const workflow=()=>flow??=integrated(root,()=>start()(null).running,undefined,()=>config.continuousReviews)
  let live,busy=false,warning=''
  const same=c=>live&&live.config.port===c.port&&live.config.address===c.address
  if(!workflowsOnly&&config.enabled&&secret){
    try{live=await gateway(root,validate(config),secret)}
    catch{warning='재연결 실패. 네트워크 주소와 포트를 확인하고 다시 적용하세요.'}
  }
  const state=()=>({config,interfaces:interfaces(),protected:!!secret,active:!!live,hub,
    fingerprint:live?.fingerprint,warning})
  const manager=missionService(root,request)
  if(workflowsOnly)manager.schedule()
  const api=async({action,settings,value})=>{
    if(workflowsOnly&&!['team','integrated','mission'].includes(action))throw Error('팀 작업만 지원합니다.')
    if(action==='state')return state()
    if(action==='mission')return {job:await (value?.restore&&!value.op?manager.restore():manager.action(value))}
    if(action==='integrated'){
      const data=workflow()(value)
      return value?.options?{...data,missionApi:1}:data
    }
    if(action==='team'){
      if(value?.start&&flow?.().running)throw Error('통합 작업을 먼저 마쳐 주세요.')
      const {id,running,stopping,status,note,log,direct,account,count}=start()(value)
      return {id,running,stopping,status,note:!!note,count:count??log?.length,direct,account}
    }
    if(busy)throw Error('설정 처리 중입니다.')
    busy=true
    try{
      if(action==='test'){
        const c=validate({...settings,enabled:true})
        if(!same(c))await probe(c)
        return {results:await inspect(c),port:same(c)?'현재 사용 중':'사용 가능'}
      }
      if(action!=='apply'&&action!=='off')throw Error('지원하지 않는 작업입니다.')
      const c=validate(action==='off'?{...config,enabled:false}:{continuousReviews:config.continuousReviews,...settings})
      const key=action==='off'?secret:await password(value,secret)
      if(c.enabled&&!key)throw Error('최초 연결에는 접속 암호가 필요합니다.')
      const next=c.enabled?(same(c)?live:await gateway(root,c,key)):null
      try{
        writeFileSync(path+'.tmp',JSON.stringify({config:c,secret:key}),{mode:0o600})
        renameSync(path+'.tmp',path)
      }catch{
        if(next&&next!==live)next.close()
        throw Error('설정 저장에 실패했습니다.')
      }
      if(next===live)next?.update(c,key)
      else live?.close()
      live=next
      config=c
      secret=key
      warning=''
      return state()
    }finally{busy=false}
  }
  api.start=()=>{start();manager.schedule()}
  return api
}
