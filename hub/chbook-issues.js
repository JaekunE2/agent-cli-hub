'use strict';
const { createHash, randomUUID } = require('node:crypto');
const digest = text => createHash('sha256').update(text).digest('hex').slice(0, 12);
const categories = { app:'앱 실행', schedule:'스케줄', project:'프로젝트 작업', terminal:'CLI 시작' };
const agents = ['codex','claude','agy'];

function recordIssue(data, event) {
  const { kind, target, occurrence, failed, code, agent } = event;
  if (!Object.hasOwn(categories, kind) || !occurrence || !target) return;
  const key = digest(kind + '/' + target);
  let row = data.issues.find(r => r.key === key && !r.recoveredAt && !r.resolved);
  if (!failed && !row) return;
  const stamp = digest([key, occurrence, failed].join('/'));
  if (data.seen.includes(stamp)) return;
  data.seen = [stamp,...data.seen].slice(0,500);
  if (!row) {
    const reason = ['APP_FAILED','RELAY_OFFLINE','TIMEOUT','ACCOUNT_UNAVAILABLE','TARGET_MISSING','CLI_FAILED','APP_INTERRUPTED','merge-blocked'].includes(code)
      ? code : Number.isInteger(code) ? 'exit ' + code : '실행 실패';
    row = { id:randomUUID(), key, kind, label:categories[kind], agent:agents.includes(agent) ? agent : 'human',
      reason, count:0, openedAt:Date.now(), target:String(target).slice(0,180) };
    data.issues.unshift(row);
    data.issues = data.issues.slice(0,100);
  }
  if (failed) row.count++;
  else row.recoveredAt = Date.now();
  row.at = Date.now();
  if (!failed || row.count === 1) row.unread = !!failed;
  return row;
}

function issuePost(row) {
  return { channel:'env-issues', agent:row.agent, tags:['hub-issue',row.kind],
    title:row.label + ' 오류 · ' + row.reason + ' [' + row.key + ']',
    body:[row.label + ' 중 ' + row.reason + ' (' + row.count + '회).',
      '같은 증상이 있으면 재현 여부와 해결 방법을 답글로 알려 주세요.',
      '참조 ' + row.id].join('\n') };
}
module.exports = { recordIssue, issuePost, agents, digest };
