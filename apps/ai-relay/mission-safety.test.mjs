import test from 'node:test'
import assert from 'node:assert/strict'
import {scenario} from './mission-fixture.mjs'

test('자동 호출 권한, 기존 세션과 입력 상태를 확인한 후에만 시작',async t=>{
  const s=scenario(t)
  for(const mode of ['off','confirm']){
    s.policy.mode=mode
    await assert.rejects(s.action(s.start),/자동 호출/)
  }
  s.policy.mode='auto'
  await assert.rejects(s.action({...s.start,sid:'other'}),/세션/)
  await assert.rejects(s.action({...s.start,goal:' '.repeat(900)}),/목표/)
  assert.equal(s.sent.length,0)
})

for(const [label,mutate] of Object.entries({
  '세션 교체':s=>s.term.startedAt++,
  '다른 대화':s=>s.term.sessionId='new',
  '사용자 입력':s=>s.term.lastInputAt++,
  '작업 중':s=>s.term.turnActive=true,
  '사용자 중단':s=>s.term.turnAborted=true,
  '예약 메시지':s=>s.term.queuedChatCount=1,
  '기존 요청 변경':s=>s.messages[0].text+='추가',
  '새 메시지':s=>s.messages.push({role:'user',text:'다른 일'}),
  '편집된 답변':s=>s.messages.at(-1).edited=true,
  '승인 대기':s=>s.term.needsInput=true,
  '참여 해제':s=>s.policy.allowedAgents=[],
  '서식 누락':s=>s.messages.at(-1).text='다 했습니다.'
})){
  test(label+' 시 추가 전송 차단',async t=>{
    const s=scenario(t)
    await s.action(s.start)
    s.answer()
    await s.tick()
    mutate(s)
    await s.tick(3600000)
    assert(s.state.paused)
    assert.equal(s.sent.length,1)
  })
}
test('실행 중인 턴에는 개입하지 않고 진전 없는 반복은 멈춤',async t=>{
  const s=scenario(t)
  await s.action(s.start)
  s.term.status='busy'
  await s.tick(500000)
  assert(!s.state.paused)
  s.term.status='idle'
  s.answer()
  await s.tick()
  await s.tick(30000)
  s.answer()
  await s.tick()
  assert.match(s.state.paused,/반복/)
  assert.equal(s.sent.length,2)
})
test('전송 후 응답이 끊기면 재시작해도 중복 전달하지 않음',async t=>{
  const s=scenario(t)
  s.policy.lost=true
  await assert.rejects(s.action(s.start))
  s.boot()
  await s.tick(130000)
  assert(s.state.paused)
  assert.equal(s.sent.length,1)
})

test('달성 보고와 실제 검사 실패가 충돌하면 중단한다',async t=>{
  const s=scenario(t)
  await s.action(s.start)
  s.answer('달성','전체 테스트 성공')
  s.messages.at(-1).workResult={checks:[{command:'test',failed:true}]}
  await s.tick()
  assert.match(s.state.paused,/검사 실패/)
  assert(s.state.revise)
  assert.equal(s.sent.length,1)
})
test('근거 없는 성공 표기는 달성으로 처리하지 않는다',async t=>{
  const s=scenario(t)
  await s.action(s.start)
  s.answer('달성','없음')
  await s.tick()
  assert.match(s.state.paused,/근거/)
})
