import test from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs'
import {setImmediate as tick} from 'node:timers/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {integrated} from './integrated.mjs'

const plan={op:'start',goal:'사용성 검토',roles:{조사:'Dots',작성:'codex',중간:'Muse',최종:'claude'},account:1,continuous:true}
function setup(t,ask,cap=10){
  const dir=mkdtempSync(join(tmpdir(),'relay-review-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const open=()=>integrated(dir,()=>false,()=>ask,()=>cap)
  return {flow:open(),open,save:j=>writeFileSync(join(dir,'integrated.json'),JSON.stringify(j))}
}

test('통합 검수는 통과 후 반례를 찾고 합의 시 멈춘다',async t=>{
  const prompts=[]
  const answers=['조사','초안','목표 충족\n중간','최종','목표 충족\n입력 문제 검증',
    '개선본','보완 필요\n누락','수정안','목표 충족\n검산','수정안\n추가 개선 없음','목표 충족\n검증 완료\n추가 개선 없음']
  const {flow}=setup(t,async(_,text)=>{prompts.push(text);return answers.shift()})
  const {id}=flow(plan)
  await tick()
  assert.match(prompts[5],/실패 사례/)
  assert.match(prompts[7],/누락/)
  assert.equal(flow().review.reason,'추가 개선 없음')
  assert.equal(flow().review.round,4)
  assert.equal(flow().status,'승인 대기')
  assert.equal(flow({op:'approve',id}).status,'완료')
})

test('한도 검증, 같은 작업 이어가기, 중복 요청 차단과 반복 감지',async t=>{
  let calls=0
  const {flow}=setup(t,async(_,q)=>{calls++;return q.startsWith('G')?'보완 필요\n예시':'같은 안'},4)
  for(const limit of [0,5,2.5,'3',31])assert.throws(()=>flow({...plan,limit}))
  const {id}=flow({...plan,limit:1})
  await tick()
  assert.equal(calls,5)
  assert.equal(flow().status,'보완 필요')
  const next={id,op:'improve',after:5}
  flow(next)
  await tick()
  assert.equal(flow().id,id)
  assert.equal(calls,9)
  assert.match(flow().review.reason,/반복/)
  assert.throws(()=>flow(next))
  assert.throws(()=>flow({id,op:'approve'}))
})

test('이미 수신한 G2에서 복구해 미완료 단계만 실행하고 정리한다',async t=>{
  let calls=0
  const {flow,open,save}=setup(t,async(_,q)=>q.startsWith('G')?'목표 충족\n검증':'안 '+(++calls))
  const {id}=flow({...plan,limit:1})
  await tick()
  save({...flow(),running:true,review:{continuous:true,limit:5,round:1}})
  const restart=open()
  assert.equal(restart().status,'일시정지')
  restart({id,op:'resume'})
  restart({id,op:'finish'})
  await tick()
  assert.equal(calls,4)
  assert.equal(restart().steps.length,7)
  assert.equal(restart().status,'승인 대기')
})
