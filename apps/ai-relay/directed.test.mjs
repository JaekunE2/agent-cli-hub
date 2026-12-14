import test from 'node:test'
import assert from 'node:assert/strict'
import {directed,toPickle} from './team.js'

test('문장 안의 멘션과 전달 요청을 함께 인식한다',()=>{
  for(const text of [
    'Muse야 너가 생각하는 한국연예인중 가장 이쁜사람을 @Dots 에게 전달해줘',
    '결과를 @Dots에게 전해 줘','정리해서 @닷츠한테 보내줘','안부를 @Dots 전달해 주세요'
  ])assert.equal(directed('Muse',text),true,text)
  assert.equal(directed('Dots','이 내용을 @Muse 에게 전달해줘'),true)
  for(const text of ['이건 @Dots 기능이야','이걸 @Dots에게 전달하지 마','이걸 @Dots에게 전달해 주지 마',
    '메일 user@Dots에게 전달해줘','이걸 @DotsOther 에게 전달해줘','@Dots에게 보내지 마','이걸 @Dots 에게 전달해도 돼?'])
    assert.equal(directed('Muse',text),false,text)
})

test('반복 언급 뒤의 실제 대화 지시를 찾고 질문과 금지는 제외한다',()=>{
  assert.ok(directed('Dots','왜 Muse가 안되는지 모르겠지만 다시한번 Muse랑 대화하면서 저것을 고도화해줘'))
  assert.ok(directed('Muse','Dots가 안 돼도 닷과 논의하면서 보완해 주세요.'))
  for(const text of ['Muse가 안 돼서 Muse랑 대화하면서 고도화할 수 있나?', 'Muse랑 대화하면서 검토하지 마','Muse가 왜 안 되는지 확인해줘','Muse와 대화하면서 고도화하는 방법을 설명해줘'])
    assert.ok(!directed('Dots',text),text)
})

test('문장 중간의 공동 작업 요청은 작업 이름과 무관하게 양방향으로 전달한다',()=>{
  assert.ok(directed('Dots','공모전 항목의 고도화를 @Muse와 함께 계속 고도화해주세요'))
  assert.ok(directed('Dots','이 자료를 @뮤즈랑 같이 정리해 줘.'))
  assert.ok(directed('Muse','검토안을 @Dots와 계속 다듬어 주세요'))
  assert.ok(directed('Dots','자료를 Muse와 함께 개선해줘'))
  for(const text of ['자료를 @Muse와 함께 개선하지 마','이걸 @Muse와 같이 해도 돼?', '이걸 @Muse와 함께 하는 방법을 알려줘','자료를 @Muse와 공유하지 않고 정리해주세요','@Muse와 함께하지 말아줘','공모전 내용을 @Muse와 함께 고도화할 수 있어?','검토는 @Muse와 별개로 진행해줘'])
    assert.equal(directed('Dots',text),false,text)
})

test('공동 작업은 특정 동사나 함께라는 부사 없이도 전달한다',()=>{
  for(const text of ['다시 했으니 공모전을 다시 뮤즈와 작업하여 고도화해주세요','뮤즈랑 초안을 재구성해줘','공모전은 Muse와 보완해 주세요','선정 기준을 @뮤즈와 협의한 뒤 문단을 다듬어줘'])
    assert.equal(directed('Dots',text),true,text)
  assert.ok(directed('Muse','검토표를 닷과 작업하여 고도화해주세요'))
  for(const text of ['뮤즈와 비교해줘','뮤즈와의 차이를 설명해줘','뮤즈와 대화한 내용을 요약해줘','뮤즈와 작업하지 말고 고도화해줘','뮤즈와 연락하지 않고 직접 검토해줘','뮤즈와 작업해도 돼?'])
    assert.equal(directed('Dots',text),false,text)
})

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
