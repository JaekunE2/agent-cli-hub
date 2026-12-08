'use strict';

const { createGeminiChat } = require('./gemini-chat');
const { DEFAULT_MODEL } = require('./gemini-generate');
const assignGroup = require('./chat-session-group');

module.exports = function createGeminiChatRoutes(hub, chats = createGeminiChat(hub)) {
  return async (p, url, req, res, body, send) => {
    if (p !== '/api/gemini-chat') return false;
    const reply = (status, data) => { send(res, status, data); return true; };
    if (req.method === 'GET') {
      const id = url.searchParams.get('id');
      const imagePath = url.searchParams.get('image');
      if (imagePath) {
        const image = chats.images.resolve(imagePath, chats.load(id)?.cwd);
        const data = chats.images.read(image);
        if (!data) return reply(404, { error: '첨부할 이미지를 찾을 수 없습니다. 파일 선택으로 다시 첨부하세요.' });
        res.writeHead(200, { 'content-type': image.mimeType, 'content-length': data.length, 'x-content-type-options': 'nosniff', 'cache-control': 'private, no-store' });
        res.end(data);
        return true;
      }
      if (url.searchParams.has('account')) return reply(200, { models: await chats.models(url.searchParams.get('account')) });
      if (!id) return reply(200, { chats: chats.list(), accounts: chats.accounts(), model: DEFAULT_MODEL });
      const chat = chats.load(id);
      if (!chat) return reply(404, { error: 'Gemini API 대화를 찾을 수 없습니다.' });
      const result = chats.view(chat);
      if (result.cli && !result.cli.sessionId) {
        const branch = hub.conversationBranches?.lineageFor(id)?.children.find(child => child.childSessionId);
        if (branch) result.cli.sessionId = branch.childSessionId;
      }
      return reply(200, result);
    }
    if (req.method !== 'POST') return reply(405, { error: '허용하지 않는 요청입니다.' });
    try {
      const input = await body(req);
      if (input?.action === 'create') return reply(201, assignGroup(hub, chats.create(input)));
      if (input?.action === 'start') return reply(201, assignGroup(hub, await chats.start(input)));
      const chat = chats.load(input?.id);
      if (!chat) return reply(404, { error: 'Gemini API 대화를 찾을 수 없습니다.' });
      if (input.action === 'send') return reply(200, await chats.send(chat, input));
      if (input.action === 'dot-send') return reply(200, await chats.send(chat, input, { origin: 'dot' }));
      if (input.action === 'handoff') {
        const result = await chats.handoff(chat, input);
        return reply(result.ok ? 200 : 400, result);
      }
      return reply(400, { error: '지원하지 않는 대화 작업입니다.' });
    } catch (error) {
      return reply(400, { error: error.code ? 'Gemini API 대화를 처리하지 못했습니다.' : error.message });
    }
  };
};
