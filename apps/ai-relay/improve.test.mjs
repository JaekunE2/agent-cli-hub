import test from 'node:test'
import assert from 'node:assert/strict'
import {setImmediate as tick} from 'node:timers/promises'
import {wantsReview,verdict} from './improve.mjs'
import {collaboration} from './team.mjs'
import {directed} from './team.js'

const start={start:true,first:'Muse',account:1,expected:'a'.repeat(24),goal:'고도화해줘'}
test('일반 대화와 일회성 요청에는 반복 검토를 켜지 않는다',()=>{
  for(const msg of ['검토해줘','고도화 한 번만','반복하지 말고 고도화해줘','고도화 가능해?'])
    assert.equal(wantsReview(msg),false)
  assert.ok(directed('Dots','뮤즈와 공모전 고도화 진행'))
  assert.ok(wantsReview('계속 개선해줘'))
  assert.equal(verdict('목표 충족'),'판정 근거 미확인')
})
test('작성자가 최종 답변이라고 써도 상대 검토 후 수정하고 다시 평가한다',async()=>{
  for(const first of ['Dots','Muse']){
    const calls=[]
    const team=collaboration(async()=>async(name,text)=>{
      calls.push({name,text})
      return ['최종 답변 A','보완 필요\n분모 누락','수정안 B','**목표 충족**\n분모 포함','수정안 B'][calls.length-1]
    })
    const j=team({...start,first})
    await tick()
    assert.equal(j.status,'답변 도착 · 2차 검토 통과')
    assert.equal(calls.length,5)
    assert.ok(calls[2].text.endsWith('분모 누락'))
    assert.ok(calls[3].text.endsWith('수정안 B'))
    assert.equal(calls[4].name,first)
  }
})
test('4회 미달과 사용자 확인은 성공으로 표시하지 않는다',async()=>{
  for(const blocked of [false,true]){
    let n=0
    const team=collaboration(async()=>async name=>{
      n++
      return name==='Dots'?(blocked?'사용자 확인\n자료 필요':'보완 필요\n누락 '+n):'안 '+n
    })
    const j=team(start)
    await tick()
    assert.equal(n,blocked?3:9)
    assert.match(j.status,blocked?/사용자 확인/:/검토 한도/)
  }
})
test('재시작 시 진행 중인 검토 차수와 수정안을 복원한다',async()=>{
  let data
  const store={load:()=>data,save:j=>{data=structuredClone(j)}}
  const replies=['초안','보완 필요\n수정 요청','개선문']
  const team=collaboration(async()=>async()=>replies.shift()||new Promise(()=>{}),store)
  const {id}=team(start)
  await tick()
  assert.equal(data.review.round,2)
  const calls=[]
  const resumed=collaboration(async()=>async(name,text)=>{
    calls.push(text)
    return calls.length===1?'목표 충족\n수정 확인':'정리 완료'
  },store)
  await tick()
  assert.ok(calls[0].endsWith('개선문'))
  assert.equal(resumed({id}).status,'답변 도착 · 2차 검토 통과')
})
test('중간에 추가한 개선 기준은 이전 판정으로 종결하지 않는다',async()=>{
  const calls=[]
  const team=collaboration(async()=>async(name,text)=>{
    calls.push(text)
    if(calls.length===2)team({id:j.id,note:'소요 시간도 포함'})
    return ['기존안','목표 충족\n기존 기준 충족','수정안','목표 충족\n시간 포함','수정안'][calls.length-1]
  })
  const j=team(start)
  await tick()
  assert.equal(j.status,'답변 도착 · 2차 검토 통과')
  assert.ok(calls[2].endsWith('소요 시간도 포함'))
})
