'use strict';

const { agents } = require('./structured-providers');
const assignGroup = require('./chat-session-group');
const { updateSince, waitForChatUpdate } = require('./structured-chat-updates');
const { localServers } = require('./local-llm-servers');
const { localAccess } = require('./schedule-api-input');

module.exports = function structuredChatRoutes(chats, hub) {
  const servers = localServers(hub);
  const publicServers = () => servers.list().map(server => {
    const url = new URL(server.url);
    url.username = url.password = url.search = url.hash = '';
    return { ...server, url: url.href.replace(/\/+$/, '') };
  });
  const serverSettings = () => ({ servers: publicServers(), perf: servers.perf(), settings: servers.settings(), compatibility:true });
  return async (p, url, req, res, body, send) => {
    if (p === '/api/local-llm/servers') {
      try {
        if (req.method === 'GET' && url.searchParams.has('model')) {
          send(res, 200, { efforts: await servers.efforts(url.searchParams.get('server'), url.searchParams.get('model')) });
        } else if (req.method === 'GET' && url.searchParams.has('models')) {
          send(res, 200, { models: await servers.models(url.searchParams.get('server')) });
        } else if (req.method === 'GET') send(res, 200, serverSettings());
        else if (req.method === 'POST') {
          const input = await body(req);
          if (input.action === 'compatibility') {
            if (!localAccess(req)) {
              send(res, 403, { error: '호환성 검사는 Hub가 설치된 PC에서 시작하세요.' });
              return true;
            }
            const controller = new AbortController();
            res.once('close', () => controller.abort());
            const steps = await servers.compatibility(input.id, input.model, controller.signal);
            if (!res.destroyed) send(res, 200, { steps });
            return true;
          }
          if (input.action === 'remove') {
            if (chats.list('local').some(chat => chat.serverId === input.id)) throw new Error('이 서버에 연결된 대화가 있습니다.');
            servers.remove(input.id);
          } else if (input.action === 'add') await servers.add(input);
          else if (input.action === 'round-limit') servers.setFlag('limitRounds', input.enabled);
          else if (input.action === 'command-auto-approve') servers.setFlag('autoApproveCommands', input.enabled);
          else if (input.action === 'delete-auto-approve') servers.setFlag('autoApproveDeletes', input.enabled);
          else if (input.action === 'perf') send(res, 200, { perf: servers.perf(), settings: servers.setPerf(input.id, input) });
          else throw new Error('지원하지 않는 요청입니다.');
          if (input.action !== 'perf') send(res, 200, serverSettings());
        } else send(res, 405, { error: '허용하지 않는 요청입니다.' });
      } catch (error) { send(res, 400, { error: error.message }); }
      return true;
    }
    if (p !== '/api/structured-chat') return false;
    const reply = (status, data) => { send(res, status, data); return true; };
    const query = url.searchParams;
    const incremental = query.has('after');
    const viewReply = (status, view) => reply(status, incremental ? updateSince(view, query) : view);
    if (req.method === 'GET') {
      const id = url.searchParams.get('id'), agent = url.searchParams.get('agent');
      if (!id) return reply(200, { chats: chats.list(agent, url.searchParams.get('group')),
        accounts: Object.hasOwn(agents, agent) ? chats.accounts(agent, query.get('server')) : [] });
      const chat = chats.load(id);
      if (!chat) return reply(404, { error: '구조화 채팅을 찾을 수 없습니다.' });
      if (!incremental) return reply(200, chats.view(chat));
      const update = await waitForChatUpdate(chats, chat, query, res);
      return update && !res.destroyed ? reply(200, update) : true;
    }
    if (req.method !== 'POST') return reply(405, { error: '허용하지 않는 요청입니다.' });
    try {
      const input = await body(req);
      if (input?.action === 'create') {
        if (input.agent === 'local' && input.effort !== undefined &&
          !(await servers.efforts(input.serverId || 'default', input.account)).includes(input.effort)) {
          throw new Error('모델이 지원하는 추론 설정을 선택하세요.');
        }
        return reply(201, assignGroup(hub, chats.create(input)));
      }
      const chat = chats.load(input?.id);
      if (!chat) return reply(404, { error: '구조화 채팅을 찾을 수 없습니다.' });
      if (['configure','fork','fork-replay','answer','queue-resume'].includes(input.action)) {
        require('./structured-delivery').checkSettings(chat, input);
      }
      if (input.action === 'fork' || input.action === 'fork-replay') {
        if (hub.projects?.hidden().has(chat.id)) return reply(404, { error: '대화 기록을 찾을 수 없습니다.' });
        const branch = assignGroup(hub, chats.fork(chat, input));
        hub.overviewStale?.();
        return reply(201, branch);
      }
      if (input.action === 'configure' && input.agent && input.agent !== 'local') {
        return reply(200, chats.configure(chat.id, input));
      }
      if (input.action === 'configure' && (input.agent || chat.agent) === 'local') {
        const { serverId, account, effort } = input;
        if (typeof serverId !== 'string' || !serverId ||
          !(await servers.efforts(serverId, account)).includes(effort)) {
          throw new Error('서버, 모델, 추론 설정을 확인하세요.');
        }
        return reply(200, chats.configure(chat.id, input));
      }
      if (['send','queue','dot-send'].includes(input.action)) {
        const view=await require('./structured-delivery').deliver(chats,servers,chat,input);
        return input.action==='dot-send'?reply(202,view):viewReply(202,view);
      }
      if(input.action==='receipt') {
        if(!chat.receipts?.some(r=>r.id===input.deliveryId))return reply(409,{error:'전송 기록을 확인할 수 없습니다.'});
        return viewReply(200,chats.view(chat));
      }
      if (['queue-remove', 'queue-resume'].includes(input.action)) {
        return viewReply(200, chats.queue(chat.id, input));
      }
      if (input.action === 'answer') return viewReply(200, chats.answer(chat, input));
      if (input.action === 'dismiss-questions') return viewReply(200, chats.dismissQuestions(chat,input.promptId));
      if (input.action === 'stop') {
        if (input.revision !== chat.messages.length) return reply(409, { error: '대화가 갱신됐습니다. 현재 작업을 확인하세요.' });
        return viewReply(200, chats.stop(chat));
      }
      return reply(400, { error: '지원하지 않는 대화 작업입니다.' });
    } catch (error) {
      if (error.code === 'PROJECT_CAPACITY') return reply(409, { error: error.message });
      return reply(error.status === 409 ? 409 : 400, { error: error.code ? '대화를 처리하지 못했습니다.' : error.message });
    }
  };
};
