'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const { gzipSync } = require('node:zlib');

const frameLimit = 2 * 1024 * 1024;
const frameHeaderBytes = 8;
const idleMs = 12_000;
const virtualKey = key => Number.isInteger(key) && (
  [8, 9, 13, 19, 20, 27, 32, 33, 34, 35, 36, 37, 38, 39, 40, 45, 46].includes(key) ||
  (key >= 48 && key <= 57) || (key >= 65 && key <= 90) || (key >= 112 && key <= 123)
);

function inputEvents(events) {
  if (!Array.isArray(events) || events.length > 64) throw new Error('Sandbox 입력이 너무 많습니다.');
  return events.map(event => {
    const { type, x, y, button, delta, key, text } = event || {};
    if (type === 'text' && typeof text === 'string' && text.length <= 512) return { type, text };
    if (type === 'key' && virtualKey(key)) {
      return { type, key, ctrl: event.ctrl === true, alt: event.alt === true, shift: event.shift === true };
    }
    if (type === 'release') return { type };
    if (![x, y].every(value => Number.isFinite(value) && value >= 0 && value <= 1)) throw new Error('Sandbox 입력 좌표를 확인하세요.');
    if (type === 'move') return { type, x, y };
    if (['down', 'up'].includes(type) && [0, 1, 2].includes(button)) return { type, x, y, button };
    if (type === 'wheel' && [120, -120].includes(delta)) return { type, x, y, delta };
    throw new Error('지원하지 않는 Sandbox 입력입니다.');
  });
}

function guestCommand(guest) {
  const source = fs.readFileSync(path.join(__dirname, 'sandbox-desktop-input.cs'), 'utf8');
  const script = fs.readFileSync(path.join(__dirname, 'sandbox-desktop-guest.ps1'), 'utf8');
  const wrapper = "$ErrorActionPreference = 'Stop'\nAdd-Type -TypeDefinition @'\n" + source +
    "\n'@\n$bridge = '" + guest + "'\n" + script;
  const compressed = gzipSync(wrapper).toString('base64');
  const loader = "$stream = [IO.MemoryStream]::new([Convert]::FromBase64String('" + compressed +
    "')); $zip = [IO.Compression.GZipStream]::new($stream, [IO.Compression.CompressionMode]::Decompress);" +
    " $reader = [IO.StreamReader]::new($zip); & ([ScriptBlock]::Create($reader.ReadToEnd()))";
  return 'powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand ' + Buffer.from(loader, 'utf16le').toString('base64');
}

function createSandboxDesktop(runtime) {
  let active;

  function close(session) {
    if (active !== session) return;
    active = undefined;
    clearTimeout(session.timer);
    if (session.input !== undefined) {
      try { writeRequest(session, { close: true }); } catch {}
      fs.closeSync(session.input);
    }
    if (session.frame !== undefined) fs.closeSync(session.frame);
    const cleanup = () => {
      for (const name of ['input', 'frame']) {
        try { fs.unlinkSync(path.join(session.host, name)); } catch {}
      }
      try { fs.rmdirSync(session.host); } catch {}
    };
    if (session.worker) void session.worker.then(cleanup, cleanup);
    else cleanup();
  }

  function writeRequest(session, request) {
    const data = Buffer.from(JSON.stringify({ seq: ++session.seq, ...request }) + '\n');
    fs.ftruncateSync(session.input, 0);
    fs.writeSync(session.input, data, 0, data.length, 0);
    return session.seq;
  }

  async function frame(session, events, timeout = 3500) {
    const seq = writeRequest(session, { events });
    const deadline = Date.now() + timeout;
    const header = Buffer.alloc(frameHeaderBytes);
    while (active === session && Date.now() < deadline) {
      if (session.error) throw session.error;
      if (fs.readSync(session.frame, header, 0, frameHeaderBytes, 0) === frameHeaderBytes && header.readUInt32LE(0) === seq) {
        const size = header.readUInt32LE(4);
        if (size > frameLimit) throw new Error('Sandbox 화면이 허용 크기를 초과했습니다.');
        if (size >= 4) {
          const image = Buffer.alloc(size);
          if (fs.readSync(session.frame, image, 0, size, frameHeaderBytes) === size &&
              image.readUInt16BE(0) === 0xffd8 && image.readUInt16BE(size - 2) === 0xffd9) return image;
        }
      }
      await delay(12);
    }
    throw new Error('Sandbox 화면 응답이 끊겼습니다. 웹 창을 다시 연결하세요.');
  }

  function keepAlive(session) {
    clearTimeout(session.timer);
    session.timer = setTimeout(() => close(session), idleMs).unref();
  }

  async function open() {
    if (active) throw new Error('다른 Hub 창이 Sandbox에 연결되어 있습니다.');
    const session = { token: randomUUID(), seq: 0, busy: true };
    active = session;
    try {
      const running = await runtime.list();
      if (running.size !== 1) throw new Error('실행 중인 Sandbox가 하나 있어야 합니다.');
      const [vmId] = running;
      try { await runtime.exec(vmId, 'powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -Command "exit 0"'); }
      catch {
        await runtime.connect(vmId);
        await delay(1250);
      }
      session.host = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-sandbox-desktop-'));
      const guest = path.win32.join('C:\\', 'HubDesktop-' + session.token);
      // Keep the original file handles. The guest can access this temporary directory
      // but cannot redirect host reads or writes by replacing an entry.
      session.input = fs.openSync(path.join(session.host, 'input'), 'wx+');
      session.frame = fs.openSync(path.join(session.host, 'frame'), 'wx+');
      await runtime.share(vmId, session.host, guest);
      session.worker = runtime.exec(vmId, guestCommand(guest), 0).then(
        () => { session.error = new Error('Sandbox의 화면 연결이 종료됐습니다.'); },
        error => { session.error = error; },
      );
      const image = await frame(session, [], 15_000);
      session.lastImage = image;
      session.busy = false;
      keepAlive(session);
      return { token: session.token, image: image.toString('base64'), binaryFrames: true };
    } catch (error) {
      if (session.host) close(session);
      else if (active === session) active = undefined;
      throw error;
    }
  }

  async function handle(request) {
    if (request?.action === 'open') return open();
    const session = active;
    if (!session || request?.token !== session.token) {
      if (request?.action === 'close') return {};
      throw new Error('Sandbox 화면 연결이 종료됐습니다. 다시 연결하세요.');
    }
    if (request.action === 'close') { close(session); return {}; }
    if (request.action !== 'frame' || session.busy) throw new Error('Sandbox 화면을 처리 중입니다.');
    const events = inputEvents(request.events);
    session.busy = true;
    keepAlive(session);
    try {
      const image = await frame(session, events);
      if (image.equals(session.lastImage)) return {};
      session.lastImage = image;
      return request.binary === true ? { jpeg: image } : { image: image.toString('base64') };
    }
    catch (error) { close(session); throw error; }
    finally { session.busy = false; }
  }
  return { handle };
}

module.exports = { createSandboxDesktop, guestCommand, inputEvents };
