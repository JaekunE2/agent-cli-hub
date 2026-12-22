'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const exec = promisify(execFile);
const serialPattern = /^[\w.:-]{1,150}$/;

function androidAdb() {
  const binary = process.platform === 'win32' ? 'adb.exe' : 'adb';
  const sdk = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT,
    process.env['ProgramFiles(x86)'] && path.join(process.env['ProgramFiles(x86)'], 'Android', 'android-sdk'),
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Android', 'SDK')];
  return sdk.filter(Boolean).map(dir => path.join(dir, 'platform-tools', binary)).find(file => fs.existsSync(file)) || binary;
}

function createAndroidTestDevice(run = async args => (await exec(androidAdb(), args, {
  encoding: 'buffer', windowsHide: true, timeout: 6000, maxBuffer: 16 * 1024 * 1024,
})).stdout) {
  const sessions = new Map();
  const invalid = message => Object.assign(new Error(message), { status: 409 });
  async function command(...args) {
    try { return await run(args); }
    catch (error) {
      if (error.code === 'ENOENT') throw invalid('Android SDK Platform-Tools(adb)를 설치한 뒤 테스트 기기를 다시 여세요.');
      throw invalid('Android 기기가 응답하지 않습니다. USB 연결과 디버깅 승인을 확인하세요.');
    }
  }
  async function devices() {
    const stdout = await command('devices', '-l');
    return stdout.toString('utf8').split(/\r?\n/).flatMap(line => {
      const [id, state] = line.trim().split(/\s+/, 2);
      const model = /\bmodel:([^\s]+)/.exec(line)?.[1]?.replace(/_/g, ' ');
      return serialPattern.test(id) && ['device', 'offline', 'unauthorized'].includes(state)
        ? [{ id, state, label: model || id }] : [];
    });
  }
  async function phones() {
    const ready = (await devices()).filter(d => d.state === 'device');
    const checked = await Promise.all(ready.map(async d => {
      const type = (await command('-s', d.id, 'shell', 'getprop', 'ro.build.characteristics')).toString().trim();
      return type && !/watch|tv|automotive|tablet|embedded/i.test(type) ? d : null;
    }));
    return checked.filter(Boolean);
  }
  async function phoneKey(id, key) {
    if (!Number.isInteger(key) || !(await phones()).some(d => d.id === id))
      throw invalid('선택한 휴대폰의 연결과 승인을 확인하세요.');
    await command('-s', id, 'shell', 'input', 'keyevent', String(key));
  }
  async function open(id) {
    if (!(await devices()).some(device => device.id === id && device.state === 'device')) {
      throw invalid('디버깅을 승인한 Android 기기를 선택하세요.');
    }
    for (const [key, item] of sessions) if (item.expires < Date.now()) sessions.delete(key);
    if (sessions.size >= 12) throw invalid('열어 둔 테스트 기기 창을 닫은 뒤 다시 연결하세요.');
    const token = randomUUID();
    sessions.set(token, { id, expires: Date.now() + 30000 });
    return { token };
  }
  async function use(token, operation, input = {}) {
    const item = sessions.get(token);
    if (!item || item.expires < Date.now()) throw invalid('기기 연결이 만료됐습니다. 다시 연결하세요.');
    item.expires = Date.now() + 30000;
    if (item.busy) throw invalid('직전 기기 요청을 처리 중입니다.');
    item.busy = true;
    try {
      if (operation === 'frame') {
        const png = await command('-s', item.id, 'exec-out', 'screencap', '-p');
        if (png.length < 24 || png.readBigUInt64BE(0) !== 0x89504e470d0a1a0an) throw invalid('기기 화면을 읽지 못했습니다.');
        item.width = png.readUInt32BE(16);
        item.height = png.readUInt32BE(20);
        if (!item.width || !item.height || item.width > 16384 || item.height > 16384) throw invalid('기기 화면 크기를 확인할 수 없습니다.');
        return png;
      }
      const control = (...args) => command('-s', item.id, 'shell', 'input', ...args);
      if (input.key === 'back') { await control('keyevent', '4'); return { ok: true }; }
      if (input.url !== undefined) {
        let address;
        if (typeof input.url === 'string' && input.url.length <= 500) {
          try { address = new URL(input.url); } catch {}
        }
        if (!address || !['https:', 'http:'].includes(address.protocol) || address.username || address.password) {
          throw invalid('기기에서 열 HTTP 또는 HTTPS 주소를 입력하세요.');
        }
        const quoted = "'" + address.href.replaceAll("'", "'\\''") + "'";
        await command('-s', item.id, 'shell', 'am', 'start', '-a', 'android.intent.action.VIEW', '-d', quoted);
        return { ok: true };
      }
      const point = value => Number.isFinite(value) && value >= 0 && value <= 1;
      if ((input.width !== undefined || input.height !== undefined) &&
          (input.width !== item.width || input.height !== item.height)) throw invalid('기기가 회전했습니다. 갱신된 화면에서 다시 입력하세요.');
      const coords = (x, y) => [String(Math.round(x * (item.width - 1))), String(Math.round(y * (item.height - 1)))];
      if (!item.width || !item.height || !point(input.x) || !point(input.y)) throw invalid('화면 입력 좌표를 확인하세요.');
      const from = coords(input.x, input.y);
      if (input.x2 === undefined && input.y2 === undefined) await control('tap', ...from);
      else if (point(input.x2) && point(input.y2)) await control('swipe', ...from, ...coords(input.x2, input.y2), '300');
      else throw invalid('화면 입력 좌표를 확인하세요.');
      return { ok: true };
    } finally { item.busy = false; }
  }
  return { devices, phones, phoneKey, open, use, close: token => sessions.delete(token) };
}

module.exports = { createAndroidTestDevice };
