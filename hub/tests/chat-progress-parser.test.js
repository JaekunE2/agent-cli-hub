'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { progressStream, splitReports } = require('../chat-progress-parser');
const { appendProgress, extractProgress } = require('../chat-progress-prompt');
const id = 'ab34c678901234567890abcd';
const line = (n, msg = '변경 사항 검토') => `[[HUB_PROGRESS|${id}|${n}|${msg}]]`;

test('SMART 원문, 이모지, 여러 줄, 인용, 긴 입력을 그대로 복원한다', () => {
  for (const text of ['질문\n\n첨부 📷', '가'.repeat(90000), line(55), 'abc\n\n', '  op  ']) {
    assert.deepEqual(extractProgress(appendProgress(text, id)), { text, id });
    assert.deepEqual(extractProgress(text), { text });
  }
});
test('신호를 어느 위치에서 잘라도 완전한 줄만 반영하고 일반 텍스트를 유지한다', () => {
  const text = '앞부분\r\n' + line(35) + '\r\n' + line('?') + '\n결과\n' + line(75);
  for (let i = 0; i <= text.length; i++) {
    const reports = [];
    const parser = progressStream(id, (p, m) => reports.push([p, m]));
    const visible = parser.write(text.slice(0,i)) + parser.write(text.slice(i)) + parser.end();
    assert.equal(visible, '앞부분\r\n결과\n');
    assert.deepEqual(reports.map(r=>r[0]), [35,null,75]);
  }
});
test('OFF, 잘못된 ID·범위·형식, 코드 예시와 본문 인용을 구분한다', () => {
  const example = '```txt\n' + line(60) + '\n```\n문법 '+ line(60) + '\n';
  const invalid = [line(-1), line(101), line('2.5'), line(5,'  '), line(5,'x'.repeat(500)),
    line(6).replace(id,'0'.repeat(24))].join('\n');
  assert.equal(splitReports(invalid, null, assert.fail), invalid);
  assert.equal(splitReports(example+invalid, id, assert.fail), example);
  assert.equal(splitReports('문장 중 '+line(55), id, assert.fail), '문장 중 '+line(55));
  assert.equal(splitReports('[[HUB_PROG', id, assert.fail), '[[HUB_PROG');
});
test('한 글자씩 전달해도 제어문이 화면에 나타나지 않는다', () => {
  const reports = [];
  const s = progressStream(id, n => reports.push(n));
  for (const c of line(0)+'\n'+line(100)) assert.equal(s.write(c), '');
  assert.equal(s.end(),'');
  assert.deepEqual(reports,[0,100]);
});
