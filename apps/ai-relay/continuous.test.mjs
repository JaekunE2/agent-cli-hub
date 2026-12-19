import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate as tick} from 'node:timers/promises'
import {collaboration} from './team.mjs'
import {reviewFor,verdict} from './improve.mjs'

const begin={start:true,first:'Dots',account:1,expected:'a'.repeat(24),goal:'뮤즈와 계속 고도화해줘'}
test('통과 후 새 개선점 발굴을 재시작해도 이어가고 양쪽이 검토해야 끝낸다',async()=>{
  let data
  const store={load:()=>data,save:j=>{data=structuredClone(j)}}
  const initial=['첫안','목표 충족\n기준 확인\n추가 개선 없음']
  const first=collaboration(async()=>async()=>initial.shift()||new Promise(()=>{}),store,()=>7)
  const {id}=first(begin)
  await tick()
  assert.equal(data.review.limit,7)
  assert.equal(data.review.round,2)
  assert.equal(data.review.explore,true)
  const calls=[]
  const replies=['새 위험 발견','목표 충족\n효과 검증\n추가 개선 없음',
    '반례 시험\n추가 개선 없음','목표 충족\n반례 확인\n추가 개선 없음','확정안']
  const next=collaboration(async()=>async(name,text)=>{
    calls.push(text)
    return replies.shift()
  },store,()=>1)
  await tick()
  assert.match(calls[0],/실패 사례/)
  assert.equal(next({id}).status,'답변 도착 · 3차 검토 통과 · 추가 개선 없음')
})
test('반복 통과도 사용량 한도를 넘지 않고, 일반 요청은 확장하지 않는다',async()=>{
  assert.equal(verdict('어시스턴트 메시지: 목표 충족\n대조 완료'),'목표 충족')
  assert.equal(reviewFor('더해').continuous,true)
  assert.equal(reviewFor('고도화해줘').continuous,false)
  assert.equal(reviewFor('한 번만 고도화해줘'),undefined)
  for(const limit of [undefined,1,3,30]){
    const n=limit??10
    let calls=0
    const team=collaboration(async()=>async name=>{
      calls++
      return name==='Muse'?'목표 충족\n새 관점 '+calls:'안 '+calls
    },undefined,()=>limit)
    const j=team(begin)
    await tick()
    assert.equal(calls,2*n+1)
    assert.ok(j.status.endsWith(n+'차 검토 통과 · 자동 검토 한도 도달'))
  }
})
test('일반 대화 중 추가한 계속 고도화는 앞선 답변을 제외하고 계산한다',async()=>{
  let calls=0
  const team=collaboration(async()=>async name=>{
    calls++
    return name==='Muse'?'목표 충족\n새 관점 '+calls:'안 '+calls
  })
  const j=team({...begin,goal:'초안 작성'})
  team({id:j.id,note:'계속 고도화해줘'})
  await tick()
  assert.equal(calls,22)
  assert.match(j.status,/10차 검토 통과/)
})
test('새 기준 미달은 수정 단계로 복귀하고 사용자 확인은 중단한다',async()=>{
  const responses=['초안','목표 충족\n검산 완료','추가안','보완 필요\n근거 누락','보완안','사용자 확인\n권한 필요','요약']
  const team=collaboration(async()=>async()=>responses.shift())
  const j=team(begin)
  await tick()
  assert.match(j.status,/3차 검토 · 사용자 확인/)
})
test('원문 반복 금지와 검토 반복 금지를 구별한다',()=>{
  assert.equal(reviewFor('계속 고도화해줘. 원문을 매번 반복하지 마.').continuous,true)
  assert.equal(reviewFor('고도화하되 검토를 반복하지 마.'),undefined)
})
