import test from 'node:test'
import assert from 'node:assert/strict'
import {scenario} from './mission-fixture.mjs'
import {managedPage} from './mission-page.mjs'

for(const server of [true,false])test('지속 관리와 근거 표시, 중단 및 재개 · '+(server?'릴레이 서버':'기존 허브 탭'),async t=>{
  const s=scenario(t)
  const {page,el,open,errors}=await managedPage(t,s,server)
  if(server){
    s.policy.mode='confirm'
    await el('Start').click()
    await el('Notice').getByText(/자동 호출/).waitFor()
    assert.equal(s.sent.length,0)
    s.policy.mode='auto'
  }
  await el('Start').click()
  await el('Pause').waitFor()
  assert.equal(s.sent.length,1)
  assert(!s.sent[0].nativeSlash)
  assert.match(s.sent[0].text,/사용자 목표 재고 변화를 추적해 줘/)
  s.answer('대기 20','차이 4건 확인')
  if(server)await s.tick()
  else await page.waitForFunction(()=>JSON.parse(localStorage.getItem('relay.mission.watch.v1'))?.nextAt,null,{timeout:30000})
  await el('Refresh').click()
  await el('Proof').getByText('차이 4건 확인').waitFor()
  await el('Progress').getByText(/다음 확인/).waitFor()
  assert.equal(await el('Next').innerText(),'재고 확인')
  assert(await el('').evaluate(x=>x.clientWidth>=x.scrollWidth))
  await el('Pause').click()
  await el('Resume').waitFor()
  await page.reload()
  await open()
  await el('Resume').click()
  await el('Check').click()
  await el('State').getByText(/실행 결과 확인 중/).waitFor()
  assert.equal(s.sent.length,2)
  s.term.startedAt++
  await el('Refresh').click()
  await page.waitForFunction(()=>document.querySelector('iframe').contentDocument.getElementById('missionOpen').disabled)
  await el('Clear').click()
  await el('State').getByText(/종료했습니다/).waitFor()
  assert.equal(s.sent.length,2)
  assert.deepEqual(errors,[])
})
