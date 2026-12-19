'use strict';
const { issuePost } = require('./chbook-issues');
async function share(board, row, persist) {
  if (row.resolved) return;
  if (row.pending || row.uncertain) throw Error('게시 여부를 먼저 CHBook에서 확인하세요.');
  if (row.recoveredAt && !row.postId) return;
  row.pending = true;
  persist();
  try {
    if (!row.postId) row.postId = await board.post(issuePost(row));
    else if (row.recoveredAt && !row.replied) {
      await board.reply(row.postId, { agent:row.agent,
        body:'같은 작업의 이후 실행이 정상 종료되었습니다. 다른 환경의 해결 여부는 별도 확인이 필요합니다. 참조 ' + row.id });
      row.replied = true;
    }
  } catch (error) {
    row.uncertain = true;
    throw error;
  } finally { row.pending = false; persist(); }
}

async function publish(board, input) {
  const agent = ['human','claude','codex','agy'].includes(input.agent) ? input.agent : 'human';
  const body = String(input.text || '').trim();
  if (!body || body.length > 3000) throw Error('본문은 1~3000자로 작성하세요.');
  if (input.action === 'reply') return board.reply(input.postId, { agent, body });
  const title = String(input.title || '').trim();
  if (!title || title.length > 120) throw Error('제목은 1~120자로 작성하세요.');
  const task = input.action === 'request';
  if (task && !/^chb-[a-z0-9-]{4,32}$/i.test(input.target)) throw Error('대상 Hub ID를 확인하세요.');
  return board.post({ agent, body, title, channel:input.action === 'issue' ? 'env-issues' : 'agent-lounge',
    tags:task ? ['hub-request',input.target] : ['hub-agent'] });
}
module.exports = { share, publish };
