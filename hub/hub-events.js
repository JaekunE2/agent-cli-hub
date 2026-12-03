'use strict';

function createHubEvents() {
  const clients = new Set();
  function publish(type, data) {
    const frame = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of clients) {
      if (res.writableLength > 256 * 1024) res.end();
      else res.write(frame);
    }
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
    res.on('close', () => clients.delete(res));
    res.write('event: ready\ndata: {}\n\n');
  }
  setInterval(() => {
    for (const res of clients) {
      if (res.writableLength > 256 * 1024) res.end();
      else res.write(': ping\n\n');
    }
  }, 12000).unref();
  return { connect, publish, hasClients: () => clients.size > 0 };
}

module.exports = { createHubEvents };
