import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomUUID} from 'node:crypto'
import {setImmediate as tick} from 'node:timers/promises'
import {integrated} from './integrated.mjs'

function sandbox(t){
  const path=mkdtempSync(join(tmpdir(),'relay-control-'))
  t.after(()=>rmSync(path,{recursive:true,force:true}))
  return path
}

test('기존 3회 제한에 막힌 토의에서 앞선 의견을 다시 보내지 않고 정리만 요청한다',async t=>{
  const path=sandbox(t)
  const id=randomUUID(),members=['agy','Muse','Dots']
  const steps=Array.from({length:6},(_,i)=>({
    by:members[i%3],pass:i<3?1:2,title:'의견 교환',result:'의견 '+i,state:'완료'
  }))
  steps[0].question='기능 토의'
  steps.push({by:'agy',title:'토의 정리',failed:true,state:'세션당 최대 호출 횟수(3회)에 도달했습니다.'})
  writeFileSync(join(path,'integrated.json'),JSON.stringify({
    id,members,steps,goal:'기능 토의',account:1,mode:'discussion',rounds:2,status:'확인 필요'
  }))
  const calls=[]
  const flow=integrated(path,()=>false,()=>async(by,text)=>{calls.push({by,text});return '정리 완료'})
  flow({op:'resume',id,by:'agy'})
  await tick()
  assert.equal(flow().status,'토의 완료')
  assert.equal(calls.length,1)
  assert.match(calls[0].text,/^토의 정리/)
  assert.deepEqual(flow().steps.slice(0,6),steps.slice(0,6))
  assert.equal(flow().steps.at(-1).result,'정리 완료')
})

test('현재 의견 후 정리 요청이 들어오면 새 논점이 나와도 토의를 끝낸다',async t=>{
  const calls=[]
  const flow=integrated(sandbox(t),()=>false,()=>async(by,text)=>{
    calls.push(text)
    return '의견\n[추가 논점] 새 질문이 남았나요?'
  })
  const {id}=flow({op:'start',mode:'discussion',goal:'목표',account:1,members:['agy','Dots'],rounds:6})
  flow({op:'finish',id})
  await tick()
  assert.equal(flow().status,'토의 완료')
  assert.equal(calls.length,3)
  assert.match(calls[2],/^토의 정리/)
})
