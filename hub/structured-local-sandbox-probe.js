'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { performance } = require('node:perf_hooks');

async function sandboxProbe(runtime, vmId) {
  const started = performance.now();
  const nonce = randomUUID();
  const host = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-sandbox-probe-'));
  const guest = path.win32.join('C:' + path.win32.sep, 'HubProbe-' + nonce);
  const request = path.join(host, 'request.txt');
  const response = path.join(host, 'response.txt');
  try {
    fs.writeFileSync(request, nonce, { flag: 'wx' });
    await runtime.share(vmId, host, guest);
    const script = [
      "$ErrorActionPreference = 'Stop'",
      "$value = [System.IO.File]::ReadAllText('" + path.win32.join(guest, "request.txt") + "')",
      "if ($value -cne '" + nonce + "') { exit 2 }",
      "[System.IO.File]::WriteAllText('" + path.win32.join(guest, "response.txt") + "', $value)",
    ].join('; ');
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    await runtime.exec(vmId, 'powershell.exe -NoProfile -NonInteractive -EncodedCommand ' + encoded);
    const stat = fs.lstatSync(response, { throwIfNoEntry: false });
    if (!stat?.isFile() || stat.size !== nonce.length) throw new Error('Sandbox에서 통신 응답을 받지 못했습니다.');
    const fd = fs.openSync(response, 'r');
    let value;
    try {
      const bytes = Buffer.alloc(nonce.length + 1);
      const size = fs.readSync(fd, bytes, 0, bytes.length, 0);
      value = bytes.toString('utf8', 0, size);
    } finally { fs.closeSync(fd); }
    if (value !== nonce) throw new Error('Sandbox가 반환한 통신 응답이 일치하지 않습니다.');
    return { roundTripMs: Math.round(performance.now() - started) };
  } finally {
    for (const file of [request, response]) {
      try { fs.unlinkSync(file); } catch {}
    }
    try { fs.rmdirSync(host); } catch {}
  }
}

module.exports = { sandboxProbe };
