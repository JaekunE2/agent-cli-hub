'use strict';
const path = require('node:path');
const { readJsonSafe, writeJsonAtomic } = require('./vault-formats');
const { recordIssue, issuePost } = require('./chbook-issues');
const { collect, register } = require('./chbook-inbox');
const { share, publish } = require('./chbook-share');

module.exports = function activity(hub, fetcher) {
  const file = path.join(hub.baseDir,'data','chbook-activity.json');
  const board = require('./chbook-client').client(hub.chbook,fetcher);
  const data = readJsonSafe(file) || { issues:[], seen:[], inbox:[], received:[], options:{} };
  for (const row of [...data.issues,...data.inbox]) {
    if (row.pending) Object.assign(row,{pending:false, uncertain:true});
    if (row.recoveredAt || row.resolved) row.unread = false;
  }
  let syncing;
  const save = () => writeJsonAtomic(file,data);
  const view = () => ({ peers:data.peers||[], options:data.options, lastSync:data.lastSync, error:data.error,
    issues:data.issues.map(row => ({ ...row, draft:issuePost(row) })), inbox:data.inbox });
  function record(event) {
    try {
      const row = recordIssue(data,event);
      if (row) {
        if (data.options.share && row.openedAt >= data.options.since) row.automatic = true;
        save();
      }
    } catch { console.warn('[CHBook] 활동 기록 실패'); }
  }
  async function update() {
    const { hubId } = await hub.chbook.ensureIssued();
    const posts = await board.list();
    for (const row of data.issues) {
      const post = row.postId ? posts.find(p => p.id === row.postId)
        : posts.find(p => p.author?.hubId === hubId && p.body?.includes(row.id));
      if (!post) continue;
      row.postId = post.id;
      if (post.replies?.some(r => r.hubId === hubId && r.body?.includes(row.id))) row.replied = true;
      if (!row.recoveredAt || row.replied) row.uncertain = false;
    }
    collect(data,posts,hubId);
    for (const row of data.inbox.filter(r => !r.resolved && r.pendingReply)) {
      const tag = row.id.slice(0,12) + '/' + row.pendingReply;
      const replies = posts.find(p => p.id === row.postId)?.replies;
      if (!Array.isArray(replies)) continue;
      if (replies.some(r => r.hubId === hubId && r.body?.endsWith(tag))) {
        (row.reported ||= []).push(row.pendingReply);
        delete row.pendingReply;
        delete row.retryStage;
        delete row.attempts;
      } else {
        // A timed-out POST can still arrive. Require two reads without the tag.
        row.missing = (row.missing || 0) + 1;
        if (row.missing >= 2 && (row.attempts || 0) < 3) delete row.pendingReply;
      }
    }
    data.lastSync = Date.now();
    save();
    for (const row of data.inbox) {
      if (data.options.receive && data.options.project && row.type === 'request' && !row.card && row.at >= data.options.acceptFrom && row.at <= Date.now() && posts.some(p => p.id === row.postId && p.status === 'open')) {
        await register(hub,row,data.options.project);
        save();
      }
    }
    await require('./chbook-followups')(hub,data,board,save);
    for (const row of data.issues) {
      if (!data.options.share) break;
      if (row.automatic && !row.resolved && !row.pending && !row.uncertain && !row.replied && (row.recoveredAt ? row.postId : !row.postId)) {
        await share(board,row,save);
        break;
      }
    }
  }
  function sync() {
    return syncing ||= update().then(() => { data.error = ''; }, () => {
      data.error = '게시판 동기화에 실패했습니다. 연결 상태와 게시 여부를 확인하세요.';
    }).finally(() => { syncing = null; save(); });
  }
  async function action(input) {
    const { action, id } = input;
    if (action === 'sync') await sync();
    else if (action === 'options') {
      const { receive, share, project } = input;
      if (project && !hub.projects.list().some(p => p.id === project)) throw Error('프로젝트를 확인하세요.');
      const prev = data.options;
      if (input.repeat && !project) throw Error('반복 오류를 등록할 프로젝트를 선택하세요.');
      data.options = { receive:receive === true, share:share === true, report:input.report === true && receive === true,
        repeat:input.repeat === true,
        repeatFrom:prev.repeat && project === prev.project ? prev.repeatFrom : Date.now(),
        project:(receive === true || input.repeat === true) && project || '', since:prev.share && share ? prev.since : Date.now(),
        acceptFrom:prev.receive && receive && project === prev.project ? prev.acceptFrom : Date.now() };
      if (!share) for (const row of data.issues) row.automatic = false;
    } else if (action === 'retry-reply') {
      const row = data.inbox.find(r => r.id === id);
      if (!row?.pendingReply || row.resolved || !data.options.report || !data.options.receive || row.missing < 2 ||
          !(row.attempts >= 3) || syncing) throw Error('먼저 게시 여부를 동기화하세요.');
      row.attempts = 0;
      await sync();
    } else if (action === 'read') {
      for (const row of [...data.issues,...data.inbox]) if (row.id === id) row.unread = false;
    } else if (action === 'register') {
      const row = [...data.inbox,...data.issues].find(r => r.id === id);
      if (!row) throw Error('수신 기록이 없습니다.');
      await register(hub,row,input.project);
    } else if (action === 'share') {
      const row = data.issues.find(r => r.id === id);
      if (!row) throw Error('오류 기록이 없습니다.');
      await share(board,row,save);
    } else if (['reply','request','note','issue'].includes(action)) {
      await publish(board,input);
      return { ...view(), error:'' };
    } else throw Error('지원하지 않는 CHBook 요청입니다.');
    save();
    return view();
  }
  function attention() {
    const inbox = data.inbox.filter(row => row.unread).sort((a,b) => b.at - a.at);
    const issues = data.issues.filter(row => row.unread && !row.recoveredAt && !row.resolved);
    const alerts = [];
    if (inbox.length) alerts.push({ kind:'chbook', id:'inbox', event:inbox[0].id, at:inbox[0].at,
      title:'CHBook', reason:'확인할 활동 ' + inbox.length + '건' });
    // Rows are prepended when an incident opens. Retries must not change its alert identity.
    if (issues.length) alerts.push({ kind:'hub-issue', id:'local', event:issues[0].id, at:issues[0].openedAt,
      title:'허브 로컬 오류', reason:issues[0].label + ' · ' + issues[0].reason + (issues.length > 1 ? ' 외 ' + (issues.length-1) + '건' : '') });
    return alerts;
  }
  async function poll() {
    if (data.options.receive || data.options.share) await sync();
    for (const row of data.issues) {
      const {repeat,project,repeatFrom} = data.options;
      if (!repeat || !project) break;
      if (row.kind === 'project' || row.card || row.resolved || row.recoveredAt || row.count < 2 || row.openedAt < repeatFrom) continue;
      await register(hub,row,project);
      save();
    }
  }
  return { record, action, view, poll, attention };
};
