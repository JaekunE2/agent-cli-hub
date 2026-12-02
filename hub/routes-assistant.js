'use strict';

// HTTP route handlers for Hub Assistant (Phase A & B):
// - /api/assistant/* (status, memory, weather, briefing, document)
// - /api/gmail/* (status, auth/start, disconnect, messages, message, draft, send)
// - /api/naver-mail/* (status, config, disconnect, messages, send)

function createAssistantRoutes({ assistantCore, gmailMod, naverMailMod, calendarMod, driveMod }) {
  async function handleAssistantRoutes(p, url, req, res, body, send) {
    if (p === '/api/assistant/status' && req.method === 'GET') {
      send(res, 200, {
        ok: true,
        memory: assistantCore.readMemory(),
        gmail: gmailMod.status(),
        naverMail: naverMailMod.status(),
        drive: typeof driveMod?.status === 'function' ? driveMod.status() : null,
        calendarConnected: Boolean(calendarMod),
      });
      return true;
    }

    if (p === '/api/assistant/memory') {
      if (req.method === 'GET') {
        send(res, 200, { ok: true, memory: assistantCore.readMemory(), context: assistantCore.buildMemoryContext() });
        return true;
      }
      if (req.method === 'POST') {
        const b = await body(req);
        try {
          const memory = assistantCore.saveMemory(b);
          send(res, 200, { ok: true, memory, context: assistantCore.buildMemoryContext() });
        } catch (e) {
          send(res, 400, { error: e.message });
        }
        return true;
      }
    }

    if (p === '/api/assistant/weather' && req.method === 'GET') {
      try {
        const weather = await assistantCore.getWeather({
          lat: url.searchParams.get('lat'),
          lon: url.searchParams.get('lon'),
          city: url.searchParams.get('city'),
        });
        send(res, 200, weather);
      } catch (e) {
        send(res, 502, { error: e.message });
      }
      return true;
    }

    if (p === '/api/assistant/briefing' && req.method === 'GET') {
      const briefing = await assistantCore.buildBriefing({ calendarMod, gmailMod, naverMailMod });
      send(res, 200, briefing);
      return true;
    }

    if (p === '/api/assistant/document' && req.method === 'POST') {
      const b = await body(req);
      try {
        const doc = assistantCore.createDocument(b);
        send(res, 200, doc);
      } catch (e) {
        send(res, 400, { error: e.message });
      }
      return true;
    }

    if (p === '/api/gmail/status' && req.method === 'GET') {
      send(res, 200, { ok: true, ...gmailMod.status() });
      return true;
    }
    if (p === '/api/gmail/auth/start' && req.method === 'POST') {
      try {
        send(res, 200, gmailMod.authStart());
      } catch (e) {
        send(res, 400, { error: e.message });
      }
      return true;
    }
    if (p === '/api/gmail/disconnect' && req.method === 'POST') {
      send(res, 200, gmailMod.disconnect());
      return true;
    }
    if (p === '/api/gmail/messages' && req.method === 'GET') {
      try {
        const r = await gmailMod.listMessages({
          q: url.searchParams.get('q') || '',
          maxResults: url.searchParams.get('limit') || 10,
        });
        send(res, 200, r);
      } catch (e) {
        send(res, e.code === 'NOT_CONNECTED' ? 400 : 502, { error: e.message });
      }
      return true;
    }
    if (p === '/api/gmail/message' && req.method === 'GET') {
      try {
        send(res, 200, await gmailMod.getMessage(url.searchParams.get('id') || ''));
      } catch (e) {
        send(res, e.code === 'NOT_CONNECTED' ? 400 : 502, { error: e.message });
      }
      return true;
    }
    if (p === '/api/gmail/draft' && req.method === 'POST') {
      const b = await body(req);
      try {
        send(res, 200, await gmailMod.createDraft(b));
      } catch (e) {
        send(res, e.code === 'NOT_CONNECTED' ? 400 : 400, { error: e.message });
      }
      return true;
    }
    if (p === '/api/gmail/send' && req.method === 'POST') {
      const b = await body(req);
      try {
        send(res, 200, await gmailMod.sendMessage(b));
      } catch (e) {
        send(res, e.code === 'NOT_CONNECTED' ? 400 : 400, { error: e.message });
      }
      return true;
    }

    if (p === '/api/naver-mail/status' && req.method === 'GET') {
      send(res, 200, { ok: true, ...naverMailMod.status() });
      return true;
    }
    if (p === '/api/naver-mail/config' && req.method === 'POST') {
      const b = await body(req);
      try {
        send(res, 200, { ok: true, ...await naverMailMod.connect(b) });
      } catch (e) {
        send(res, 400, { error: e.message, code: e.code });
      }
      return true;
    }
    if (p === '/api/naver-mail/disconnect' && req.method === 'POST') {
      send(res, 200, naverMailMod.disconnect());
      return true;
    }
    if (p === '/api/naver-mail/messages' && req.method === 'GET') {
      try {
        const r = await naverMailMod.listMessages({
          limit: url.searchParams.get('limit') || 10,
          query: url.searchParams.get('q') || '',
          folder: url.searchParams.get('folder') || 'INBOX',
        });
        send(res, 200, r);
      } catch (e) {
        send(res, e.code === 'NOT_CONNECTED' ? 400 : 502, { error: e.message, code: e.code });
      }
      return true;
    }
    if (p === '/api/naver-mail/send' && req.method === 'POST') {
      const b = await body(req);
      try {
        send(res, 200, await naverMailMod.sendMessage(b));
      } catch (e) {
        send(res, e.code === 'NOT_CONNECTED' ? 400 : 400, { error: e.message });
      }
      return true;
    }

    return false;
  }

  return { handleAssistantRoutes };
}

module.exports = { createAssistantRoutes };
