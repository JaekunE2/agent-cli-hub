'use strict';

const { agents } = require('./structured-providers');
const assignGroup = require('./chat-session-group');
const { updateSince, waitForChatUpdate } = require('./structured-chat-updates');

module.exports = function structuredChatRoutes(chats, hub) {
  return async (p, url, req, res, body, send) => {
    if (p !== '/api/structured-chat') return false;
    const reply = (status, data) => { send(res, status, data); return true; };
    const query = url.searchParams;
    const incremental = query.has('after');
    const viewReply = (status, view) => reply(status, incremental ? updateSince(view, query) : view);
    if (req.method === 'GET') {
      const id = url.searchParams.get('id'), agent = url.searchParams.get('agent');
      if (!id) return reply(200, { chats: chats.list(agent, url.searchParams.get('group')),
        accounts: Object.hasOwn(agents, agent) ? chats.accounts(agent) : [] });
      const chat = chats.load(id);
      if (!chat) return reply(404, { error: '구조화 채팅을 찾을 수 없습니다.' });
      if (!incremental) return reply(200, chats.view(chat));
      const update = await waitForChatUpdate(chats, chat, query, res);
      return update && !res.destroyed ? reply(200, update) : true;
    }
    if (req.method !== 'POST') return reply(405, { error: '허용하지 않는 요청입니다.' });
    try {
      const input = await body(req);
      if (input?.action === 'create') return reply(201, assignGroup(hub, chats.create(input)));
      const chat = chats.load(input?.id);
      if (!chat) return reply(404, { error: '구조화 채팅을 찾을 수 없습니다.' });
      if (input.action === 'send') return viewReply(202, chats.send(chat, input));
      if (input.action === 'dot-send') return reply(202, chats.send(chat, input, 'dot'));
      if (input.action === 'answer') return viewReply(200, chats.answer(chat, input));
      if (input.action === 'stop') {
        if (input.revision !== chat.messages.length) return reply(409, { error: '대화가 갱신됐습니다. 현재 작업을 확인하세요.' });
        return viewReply(200, chats.stop(chat));
      }
      return reply(400, { error: '지원하지 않는 대화 작업입니다.' });
    } catch (error) {
      return reply(400, { error: error.code ? '대화를 처리하지 못했습니다.' : error.message });
    }
  };
};
