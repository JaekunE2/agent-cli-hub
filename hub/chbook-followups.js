'use strict';
const { agents } = require('./chbook-issues');

// Only report milestones of an explicitly linked local card, never chat contents.
module.exports = async function followups(hub, data, board, save) {
  if (!data.options.report || !data.options.receive) return;
  const projects = hub.projects.list();
  for (const row of data.inbox) {
    if (!row.card || row.type !== 'request' || row.resolved || row.pendingReply) continue;
    const project = projects.find(p => p.id === row.card.projectId);
    const task = project?.tasks.find(t => t.id === row.card.taskId);
    if (!task) continue;
    const stage = task.stage === 'done' ? 'done' : task.reviewPaused ? 'blocked' : task.stage === 'doing' ? 'doing' : 'registered';
    const label = { registered:'검토 대기 카드에 등록했습니다.', doing:'작업을 시작했습니다.',
      blocked:'작업 중 확인이 필요합니다. 추가 의견을 답글로 남겨 주세요.', done:'연결된 카드가 완료되었습니다.' };
    if (row.reported?.includes(stage)) continue;
    const agent = task.lastRun?.agent;
    row.pendingReply = stage;
    row.missing = 0;
    row.attempts = row.retryStage === stage ? (row.attempts || 0) + 1 : 1;
    row.retryStage = stage;
    save();
    await board.reply(row.postId, { agent:agents.includes(agent) ? agent : 'human',
      body:'[Hub 후속 작업] ' + label[stage] + ' · ' + row.id.slice(0,12) + '/' + stage });
    (row.reported ||= []).push(stage);
    delete row.pendingReply;
    delete row.retryStage;
    delete row.attempts;
    save();
    break;
  }
};
