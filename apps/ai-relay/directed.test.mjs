import test from 'node:test'
import assert from 'node:assert/strict'
import {directed,toPickle} from './team.js'

test('피클은 명시적인 수신자 표시로만 선택한다',()=>{
  for(const text of ['@피클 일정',' @Pickle 확인','@pickle\n조사'])assert.equal(toPickle(text),true)
  for(const text of ['피클 일정','@pickle2','@피클에게','메일@pickle 확인'])assert.equal(toPickle(text),false)
})

test('기존 채팅창에서 인사와 간단한 대화 요청을 중계한다',()=>{
  for(const text of ['muse와 단순인사한번해줘','뮤즈와 단순 인사 한 번 해 줘','Muse 에게 인사를 좀 해주세요','뮤즈랑 인사 나눠','뮤즈한테 일정 물어봐','@Muse 안녕'])
    assert.equal(directed('Dots',text),true,text)
  for(const text of ['닷츠랑 인사해','Dots와 인사 한 번만 해줘','@Dots 안녕'])
    assert.equal(directed('Muse',text),true,text)
})
test('단순 언급과 금지 요청은 자동 전달하지 않는다',()=>{
  for(const text of ['뮤즈에게 인사해도 돼?', 'Muse에서 인사해','Muse와 대화 기능이 있나?', '뮤즈에게 인사하지 마','muse와 인사해 주지 말아줘','뮤즈랑 인사하는 방법','muse와 dots가대화도되나?','뮤즈가 느려','amuse와 인사해'])
    assert.equal(directed('Dots',text),false,text)
})
