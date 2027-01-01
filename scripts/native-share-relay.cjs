'use strict';
const http = require('node:http');
const { once } = require('node:events');
const { WebSocketServer } = require('../hub/node_modules/ws');

// Use the deployed worker's routes and room logic with in-memory storage and loopback sockets.
module.exports = async function startMockRelay(secret) {
  const { ShareRoom, handleWorkerRequest } = await import('../relay-worker/src/index.js');
  const rooms = new Map();
  let deletedRoomId, deletedSuggestionId;
  const SHARE_ROOMS = {
    idFromName: id => id,
    get(id) {
      if (!rooms.has(id)) {
        const data = new Map();
        const storage = {
          get: key => structuredClone(data.get(key)),
          put: (key, value) => data.set(key, structuredClone(value)),
          setAlarm() {},
          deleteAll() { data.clear(); deletedRoomId = id; },
        };
        rooms.set(id, new ShareRoom({ storage }));
      }
      return rooms.get(id);
    },
  };
  const server = http.createServer(async (req, res) => {
    try {
      if (req.url === '/favicon.ico') return res.writeHead(204).end();
      const { method, headers } = req;
      const request = new Request(new URL(req.url, 'http://127.0.0.1'), {
        method, headers, ...(method === 'POST' ? { body: req, duplex: 'half' } : {}),
      });
      if (req.url.endsWith('/suggest')) {
        const body = await request.clone().json();
        if (Object.keys(body).sort().join(',') !== 'ciphertext,iv') return res.writeHead(400).end();
      }
      const response = await handleWorkerRequest(request, { RELAY_SECRET: secret, SHARE_ROOMS });
      if (method === 'DELETE' && response.ok && req.url.includes('/suggestions/')) {
        deletedSuggestionId = req.url.split('/').pop();
      }
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(await response.text());
    } catch {
      res.writeHead(500).end();
    }
  });
  const sockets = new WebSocketServer({ server });
  sockets.on('connection', (socket, req) => {
    const room = rooms.get(req.url.split('/')[3]);
    if (!room) return socket.close();
    room.sockets.add(socket);
    socket.on('close', () => room.sockets.delete(socket));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return {
    url: 'http://127.0.0.1:' + server.address().port,
    rooms,
    getDeletedRoomId: () => deletedRoomId,
    getDeletedSuggestionId: () => deletedSuggestionId,
    close: () => new Promise(resolve => { sockets.close(); server.close(resolve); }),
  };
};
