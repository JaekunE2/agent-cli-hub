'use strict';

function createHubEvents() {
  const clients = new Set();
  function broadcast(frame) {
    for (const res of clients) {
      try {
        if (res.destroyed || res.writableEnded || res.closed) clients.delete(res);
        else if (res.writableLength > 256 * 1024) {
          clients.delete(res);
          res.end();
        } else res.write(frame);
      } catch {
        clients.delete(res);
        res.destroy?.();
      }
    }
  }
  function publish(type, data) {
    broadcast(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
  }
  function connect(req, res) {
    req.setTimeout(0);
    res.writeHead(200, {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-store, no-transform',
      'x-accel-buffering': 'no',
    });
    if (clients.size >= 32) return res.end();
    clients.add(res);
    const remove = () => clients.delete(res);
    res.on('close', remove);
    res.on('error', remove);
    res.on('finish', remove);
    res.write('event: ready\ndata: {"transcript":true}\n\n');
  }
  setInterval(() => broadcast(': ping\n\n'), 12000).unref();
  return { connect, publish, hasClients: () => clients.size > 0 };
}

module.exports = { createHubEvents };
