'use strict';
const http = require('node:http');
const net = require('node:net');

function classifyRequest(headers = {}, urlPath = '/', picklePrefix = '/pickle') {
  const isFunnel = Boolean(headers['tailscale-funnel-request']);
  const hasTailnetUser = Boolean(headers['tailscale-user-login']);
  const isTailnet = !isFunnel && hasTailnetUser;
  const normPrefix = picklePrefix.replace(/\/+$/, '');
  const isPicklePath = urlPath === normPrefix || urlPath.startsWith(`${normPrefix}/`) || urlPath.startsWith(`${normPrefix}?`);

  if (isPicklePath) {
    const stripped = urlPath.slice(normPrefix.length) || '/';
    return { target: 'pickle', path: stripped.startsWith('/') ? stripped : `/${stripped}` };
  }
  if (isTailnet) {
    return { target: 'hub', path: urlPath };
  }
  return { target: 'deny', path: urlPath };
}

function rewritePickleHeaders(headers, picklePrefix = '/pickle') {
  const out = { ...headers };
  const normPrefix = picklePrefix.replace(/\/+$/, '');
  if (typeof out.location === 'string' && out.location.startsWith('/') && !out.location.startsWith(`${normPrefix}/`)) {
    out.location = `${normPrefix}${out.location}`;
  }
  if (Array.isArray(out['set-cookie'])) {
    out['set-cookie'] = out['set-cookie'].map((c) => c.replace(/;\s*Path=\//i, `; Path=${normPrefix}/`));
  } else if (typeof out['set-cookie'] === 'string') {
    out['set-cookie'] = out['set-cookie'].replace(/;\s*Path=\//i, `; Path=${normPrefix}/`);
  }
  return out;
}

function createTailscaleGateway({
  hubHost = '127.0.0.1',
  hubPort = 7777,
  pickleHost = '127.0.0.1',
  picklePort = 7792,
  picklePrefix = '/pickle',
  log = () => {},
} = {}) {
  const server = http.createServer((req, res) => {
    const decision = classifyRequest(req.headers, req.url || '/', picklePrefix);
    if (decision.target === 'deny') {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('not found');
    }
    const isPickle = decision.target === 'pickle';
    const upstream = http.request({
      hostname: isPickle ? pickleHost : hubHost,
      port: isPickle ? picklePort : hubPort,
      method: req.method,
      path: decision.path,
      headers: req.headers,
    }, (upRes) => {
      const hdrs = isPickle ? rewritePickleHeaders(upRes.headers, picklePrefix) : upRes.headers;
      res.writeHead(upRes.statusCode || 502, hdrs);
      upRes.pipe(res);
    });
    upstream.on('error', (err) => {
      log(`proxy error (${decision.target}): ${err.message}`);
      if (!res.headersSent) res.writeHead(502, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('bad gateway');
    });
    req.pipe(upstream);
  });

  // WebSocket passthrough for authenticated Tailnet mobile/desktop clients -> Hub (7777)
  server.on('upgrade', (req, socket, head) => {
    const decision = classifyRequest(req.headers, req.url || '/', picklePrefix);
    if (decision.target !== 'hub') {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    const upstream = net.connect(hubPort, hubHost, () => {
      const rawHeaders = [];
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        rawHeaders.push(`${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}`);
      }
      upstream.write(`${req.method} ${decision.path} HTTP/${req.httpVersion}\r\n${rawHeaders.join('\r\n')}\r\n\r\n`);
      if (head && head.length) upstream.write(head);
      upstream.pipe(socket);
      socket.pipe(upstream);
    });
    upstream.on('error', () => { try { socket.destroy(); } catch {} });
    socket.on('error', () => { try { upstream.destroy(); } catch {} });
  });

  return server;
}

module.exports = {
  classifyRequest,
  rewritePickleHeaders,
  createTailscaleGateway,
};
