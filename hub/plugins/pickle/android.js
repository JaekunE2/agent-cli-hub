'use strict';
// /android/… on the Pickle server: a logged-in reverse proxy to one or more android-bridge instances (each an
// Android device — a Redroid emulator or a real phone over adb — with the android-bridge container next to it).
// Pickle drives the device like a web page: the control page for its browser, the JSON API for its scripts.
//
// Config (override.json or config.json "pickle" → "android"):
//   Single device (back-compat):   { "target": "127.0.0.1:18096", "socks": "127.0.0.1:2082" }
//   Multiple selectable devices:   { "devices": [
//                                      { "id": "phone", "label": "실제 폰",     "target": "127.0.0.1:18097", "socks": "127.0.0.1:2082" },
//                                      { "id": "emu",   "label": "에뮬레이터", "target": "127.0.0.1:18096", "socks": "127.0.0.1:2082" }
//                                    ], "default": "phone" }
//   target = the bridge as seen from the far end; socks = optional SOCKS5 (CONNECT, no auth) that reaches it,
//   e.g. the homelink "socks" service of the server. Without "android" the route answers 404.
//   token = optional; for an on-device app bridge (PhoneBridge) that token-gates its API, the proxy injects
//           it as the "x-agent-token" header, e.g. { "id":"appphone","label":"폰브리지","target":"<phone-ip>:18080","token":"..." }
//
// URLs:  /android/                 → device picker (auto-redirects when there is only one device)
//        /android/<id>/            → that device's control page       /android/<id>/api/…  that device's JSON API
//        /android/api/…            → the default device (back-compat for existing scripts)
//        /android/<id>/api/agent/… → answered here, not by the bridge: the goal-driven phone agent (phone-agent.js)
const http = require('http');
const net = require('net');

function socksConnect(socks, host, port, cb) {
  const [sh, sp] = String(socks).split(':');
  const s = net.connect(Number(sp), sh || '127.0.0.1');
  let stage = 0, buf = Buffer.alloc(0), done = false;
  const fail = (e) => { if (done) return; done = true; s.destroy(); cb(e); };
  s.setTimeout(15000, () => fail(new Error('socks timeout')));
  s.on('error', fail);
  s.on('connect', () => s.write(Buffer.from([5, 1, 0])));
  s.on('data', function onData(d) {
    buf = Buffer.concat([buf, d]);
    if (stage === 0) {
      if (buf.length < 2) return;
      if (buf[0] !== 5 || buf[1] !== 0) return fail(new Error('socks: no acceptable auth'));
      buf = buf.subarray(2); stage = 1;
      const h = Buffer.from(host);
      const p = Buffer.alloc(2); p.writeUInt16BE(Number(port));
      s.write(Buffer.concat([Buffer.from([5, 1, 0, 3, h.length]), h, p]));
    }
    if (stage === 1) {
      if (buf.length < 10) return;
      if (buf[1] !== 0) return fail(new Error(`socks: connect failed (${buf[1]})`));
      s.removeListener('data', onData); s.setTimeout(0); done = true;
      cb(null, s);
    }
  });
}

class SocksAgent extends http.Agent {
  constructor(socks) { super({ keepAlive: false }); this.socks = socks; }
  createConnection(opts, cb) { socksConnect(this.socks, opts.host, opts.port, cb); }
}

// Normalise either config shape into { devices: [{id,label,target,socks}], defaultId } or null.
function normalize(c) {
  if (!c) return null;
  let devices = [];
  if (Array.isArray(c.devices)) {
    devices = c.devices.filter((d) => d && d.target).map((d, i) => ({
      id: String(d.id || `d${i + 1}`).replace(/[^a-zA-Z0-9_-]/g, '') || `d${i + 1}`,
      label: String(d.label || d.id || `기기 ${i + 1}`),
      target: String(d.target), socks: d.socks ? String(d.socks) : '',
      token: d.token ? String(d.token) : '',
    }));
  } else if (c.target) {
    devices = [{ id: 'device', label: String(c.label || '기기'), target: String(c.target), socks: c.socks ? String(c.socks) : '', token: c.token ? String(c.token) : '' }];
  }
  if (!devices.length) return null;
  const defaultId = devices.find((d) => d.id === c.default)?.id || devices[0].id;
  return { devices, defaultId };
}

function esc(s) { return String(s).replace(/[<>&"]/g, (ch) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' }[ch])); }

function pickerPage(base, devices) {
  const cards = devices.map((d) => `<a class="dev" href="${base}/android/${encodeURIComponent(d.id)}/">
    <span class="nm">${esc(d.label)}</span><span class="id">${esc(d.id)}</span></a>`).join('\n');
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>Android 기기 선택</title>
<style>body{font:15px/1.5 system-ui,sans-serif;max-width:640px;margin:32px auto;padding:0 16px;background:#111;color:#eee}
h1{font-size:18px}.dev{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:16px 18px;margin:10px 0;
border:1px solid #333;border-radius:12px;text-decoration:none;color:#eee;background:#1b1b1b}
.dev:hover{background:#262626;border-color:#4a9}.nm{font-weight:600}.id{color:#888;font-size:13px}</style>
<h1>조작할 Android 기기를 선택하세요</h1>${cards}`;
}

function createAndroid(getCfg, { dir = '', getHubCfg = () => ({}), log = () => {} } = {}) {
  let agent = null, agentFor = '';
  const cfg = () => normalize(getCfg());
  // one buffered call to a device's bridge → { status, buf }  (phone agent)
  const call = (id, method, p, body, { signal } = {}) => new Promise((ok, bad) => {
    const dev = cfg()?.devices.find((d) => d.id === id);
    if (!dev) return bad(new Error(`no android device "${id}"`));
    const [host, port] = dev.target.split(':'), data = body == null ? null : Buffer.from(JSON.stringify(body));
    const up = http.request({ host, port: Number(port), method, path: `/api${p}`, signal, agent: dev.socks ? new SocksAgent(dev.socks) : undefined,
      headers: { ...(data ? { 'content-type': 'application/json', 'content-length': data.length } : {}), ...(dev.token ? { 'x-agent-token': dev.token } : {}) } }, (r) => {
      const c = []; r.on('data', (d) => c.push(d)); r.on('error', bad); r.on('end', () => ok({ status: r.statusCode, buf: Buffer.concat(c) }));
    });
    up.on('error', (e) => bad(signal?.aborted ? signal.reason : e)); up.end(data || undefined);
  });
  const phoneAgent = dir ? require('./phone-agent').createPhoneAgent({ call, dir, log, getHubCfg, getCfg: () => getCfg()?.agent || {} }) : null;
  return {
    stop: () => phoneAgent?.stopAll(),
    enabled: () => !!cfg(),
    // rest = path parts after /android
    handle(req, res, rest, query) {
      const c = cfg();
      if (!c) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('android is not set up on this hub'); }
      const basePath = req.url.split('?')[0].replace(/\/android(\/.*)?$/, '');
      const sendHtml = (html) => { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'same-origin', 'x-robots-tag': 'noindex' }); res.end(html); };

      // /android or /android/  → picker (one device: straight to it)
      if (!rest.length) {
        if (!req.url.split('?')[0].endsWith('/')) { res.writeHead(301, { location: `${req.url.split('?')[0]}/` }); return res.end(); }
        if (c.devices.length === 1) { res.writeHead(302, { location: `${basePath}/android/${c.devices[0].id}/` }); return res.end(); }
        return sendHtml(pickerPage(basePath, c.devices));
      }

      // Resolve device + the path to forward to its bridge.
      let dev, fwd;
      const byId = c.devices.find((d) => d.id === rest[0]);
      if (byId) {
        dev = byId; fwd = rest.slice(1);
        if (!fwd.length && !req.url.split('?')[0].endsWith('/')) { res.writeHead(301, { location: `${req.url.split('?')[0]}/` }); return res.end(); }
      } else {
        dev = c.devices.find((d) => d.id === c.defaultId); fwd = rest; // back-compat: /android/api/… → default device
      }

      if (phoneAgent && fwd[0] === 'api' && fwd[1] === 'agent') return phoneAgent.handle(req, res, dev.id, fwd.slice(2), query);
      const [host, port] = String(dev.target).split(':');
      if (dev.socks && agentFor !== dev.socks) { agent = new SocksAgent(dev.socks); agentFor = dev.socks; }
      const up = http.request({ host, port: Number(port), method: req.method, path: `/${fwd.map(encodeURIComponent).join('/')}${query || ''}`,
        headers: { 'content-type': req.headers['content-type'] || 'application/octet-stream', ...(req.headers['content-length'] ? { 'content-length': req.headers['content-length'] } : {}), ...(dev.token ? { 'x-agent-token': dev.token } : {}) },
        agent: dev.socks ? agent : undefined, timeout: 200000 }, (r) => {
        const h = { 'cache-control': 'no-store', 'referrer-policy': 'same-origin', 'x-robots-tag': 'noindex' };
        for (const k of ['content-type', 'content-length']) if (r.headers[k]) h[k] = r.headers[k];
        res.writeHead(r.statusCode || 502, h);
        r.pipe(res);
      });
      up.on('timeout', () => up.destroy(new Error('android bridge timed out')));
      up.on('error', (e) => { if (!res.headersSent) { res.writeHead(502, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ error: `android bridge unreachable: ${e.message}` })); } else res.destroy(); });
      req.pipe(up);
    },
    // base = the public address (Pickle) — or, with local:true, the text for an agent on this PC that uses `ccd pickle phone`
    guide: (base, { local = false } = {}) => {
      const c = cfg();
      const devs = c ? c.devices : [];
      const multi = devs.length > 1;
      const defId = c ? c.defaultId : 'device';
      const list = devs.map((d) => `  - ${d.label}: ${local ? `--device ${d.id}` : `${base}/android/${d.id}/  (API: ${base}/android/${d.id}/api/…)`}${d.id === defId ? '  ← 기본' : ''}`).join('\n');
      const P = local ? '' : multi ? `${base}/android/${defId}/api` : `${base}/android/api`;
      const G = local ? 'ccd pickle phone GET ' : 'GET  ' + P;
      const Po = local ? 'ccd pickle phone POST ' : 'POST ' + P;
      const head = local
        ? `## 원격 안드로이드 폰 조작 (이 PC의 에이전트용)\n모든 호출: ccd pickle phone <GET|POST|DELETE> <경로> ['<JSON>'] [--device <id>]  (관제 토큰 자동, 결과는 JSON 한 줄)\n(PowerShell에 ccd가 없으면: function ccd { & '${process.execPath}' '${require('path').join(__dirname, '..', '..', 'ccd.js')}' @args })\n${multi ? `기기:\n${list}\n` : ''}`
        : `\n## 안드로이드 기기 조작 / Android (${base}/android/)\n웹 페이지처럼 보고 누르고 입력하는 안드로이드 기기입니다.${multi ? ' 여러 기기를 선택할 수 있습니다:' : ''}\n${multi ? list + '\n' : ''}- 브라우저: ${base}/android/  (기기 선택 후) 화면 클릭=탭, 끌기=스와이프, 길게=롱프레스, 아래 버튼으로 뒤로·홈·입력·앱 실행\n- 스크립트(JSON, 같은 로그인/비밀 주소)${multi ? ` — 기기별로 ${base}/android/<기기id>/api/… , 기본 기기는 ${base}/android/api/… 도 됩니다` : ''}:\n`;
      return `${head}
  ${G}/info            화면 크기, 현재 앱
  ${G}/screen.jpg      ★ 가벼운 화면 캡처(JPEG 약 25-70KB, 기본 w=540) ?w=360 ?q=60 ?crop=x1,y1,x2,y2(기기 좌표, 일부만)
                       이미지 좌표로 바로 탭: ${Po}/tap 에 {"x":..,"y":..,"img_w":540} (crop 했으면 "crop":"같은 값")
                       원본 screen.png(2-4MB)는 꼭 필요할 때만. 토큰은 이미지 픽셀 수에 비례 → 확인용은 w=360·crop 권장
  ui 가 "could not get idle state"(503)면 앱이 영상·애니메이션으로 쉬지 않는 화면(틱톡 포인트 등) → screen.jpg?w=360 사용
  ${G}/ui?compact=1    ★ 짧은 요소 목록 [{i,t(글자),x,y,c(누름가능),e(입력칸)}]  &q=출석|포인트 (해당 글자만) &format=text (한 줄씩)
  ${G}/ui              전체 요소 목록 [{i,text,desc,id,clickable,editable,bounds,x,y}]
  ${Po}/tap           {"x":..,"y":..} | {"i":요소번호} | {"text":"글자 포함"}  ("a|b" = 둘 중 하나, 누를 수 있는 요소 우선)
  ${Po}/swipe         {"dir":"up|down|left|right"} | {"x1","y1","x2","y2","ms"}
  ${Po}/longpress     {"x","y","ms"} | {"text"}
  ${Po}/text          {"text":"..."}   (입력칸을 먼저 탭; 한글은 ADBKeyBoard)
  ${Po}/key           {"key":"back|home|recents|enter|del|tab"}
  ${G}/apps            설치된 앱     ${Po}/launch {"pkg":"com..."}   ${Po}/open {"url":"https://..."}

### ★ 여러 동작을 한 번에 — 왕복·토큰 절약 (POST /batch)
  ${Po}/batch  {"steps":[ ... ], "final":"ui", "q":"포인트|잔액"}
    → 기기 쪽에서 순서대로 실행하고 한 번만 답합니다: {ok, result, steps:[{op,ok,ms,...}], final:{마지막 화면}}  (최대 170초)
    단계 예: {"launch":"com.app"} {"wait":2000} {"tap":"출석"} {"tap":{"x":540,"y":1200}} {"swipe":{"dir":"up"}} {"text":"..."} {"key":"back"}
            {"wait_ui":"출석 완료|이미 출석","timeout":15}  (글자가 뜰 때까지)  {"adcloser_wait":120}  (광고 닫힘까지)
            {"find_tap":"출석","row":"받기|GO","max_swipes":8}  (스크롤하며 찾아 탭; row=같은 줄의 버튼)  {"scroll_to":"이벤트"} (탭 없이 화면에 오게)
            {"ui":{"q":"포인트"}}  {"web":true}  {"web_click":{"i":3}}  {"web_fill":{"selector":"#q","value":".."}}  {"web_goto":"https://.."}  {"stop_app":"com.app"}
    제어: {"repeat":5,"until":{"ui_text":"오늘 모두 완료"},"steps":[...]}  {"if":{"ui_text":"닫기"},"then":[{"tap":"닫기"}],"else":[...]}  {"break":true}  {"stop":"이유"}
          조건: ui_text / ui_gone / fg(앱 패키지) / web_text / last_failed, "not":true 로 반대.   {{n}} = repeat 회차
    옵션: 단계마다 "optional":true (실패해도 계속), "delay_ms"; 전체 "delay_ms"(기본 400), "stop_on_error"(기본 true),
          "final": ui | ui_text | ui_full | web | info | none
### 오래 걸리는 반복(광고 N회·미션 여러 단계)은 기기 쪽 작업으로 — 결과만 받기
  ${Po}/jobs   (batch와 같은 본문, 최대 4시간) → {id}      ${G}/jobs/<id>/wait?timeout=120  끝날 때까지 기다렸다 결과(+최근 로그)
  ${G}/jobs  목록     ${G}/jobs/<id>?log=all     ${Po}/jobs/<id>/stop
  작업이 도는 동안 tap 같은 단일 조작은 409(기기 사용 중)로 막힙니다.
  루틴 저장(반복 출석·광고 패턴): ${Po}/routines {"name":"tiktok-ads","description":"..","steps":[...],"vars":{"rounds":10}}
     ${G}/routines  목록    ${Po}/routines/<이름>/run {"vars":{"rounds":5}}  → job (짧으면 "sync":true 로 batch처럼)

### ★ 목표만 주고 맡기기 — 화면을 보고 스스로 한 동작씩 하는 에이전트 (허브에서 실행)
  ${Po}/agent/run     {"goal":"설정에서 배터리 잔량 확인","max_steps":20,"timeout_s":300,"start":"com.android.settings"} → {id}
     옵션: "dry_run":true (첫 행동만 제안, 누르지 않음)  "start": 먼저 열 앱 패키지|https 주소  "home_on_finish":true
           "observe":"auto|web|ui|vision" (기본 auto: 웹 본문 → 요소 목록 → 화면 캡처, 쉬지 않는 화면은 바로 캡처)  "backend":"local-fast" (목록·웹 화면 판단이 약 3배 빠름) 등은 ${G}/agent/backends
  ${G}/agent/status?wait=60   끝날 때까지 기다렸다 상태·이유·로그 (&id=, &log=all)   status: running|done|blocked|failed|stopped|timeout
  ${Po}/agent/stop    즉시 중단     ${G}/agent/screen.jpg 마지막 캡처     ${G}/agent/runs 최근 실행
     결제·송금·주문 확정·비밀번호/인증번호·삭제·메시지 전송은 누르지 않고 blocked 로 멈춥니다 → reason 을 보고 사용자에게 물어보세요.
     실행 중에는 기기를 점유합니다(다른 조작은 409). goal 에 비밀번호를 적지 마세요. 정해진 반복은 routines 가 더 빠르고 정확합니다.

### 광고 자동닫기(adcloser) 연동 — 화면 캡처/AI 판단 없이 닫힘 확인
  ${G}/adcloser/status   {installed,active,count,lastClosePkg,lastCloseTs,closeSeq,settleSeq,...}
  ${G}/adcloser/wait     닫힘 대기(롱폴) ?timeout=120(1~180) &mode=settle(기본: 30초간 추가 닫기 없음)|close(첫 닫기)
       → {"result":"closed",...} | {"result":"timeout"} → 이때만 화면 확인. batch/jobs 안에서는 {"adcloser_wait":120}

### 웹페이지(브라우저)는 CDP로 — 스크린샷·스크롤 없이
  ${G}/web             현재 탭 전체 텍스트 {url,title,text}  (?links=1 클릭 목록 [{i,tag,text,href}], ?max=N, ?match=주소일부)
  ${G}/web/tabs        열린 탭 목록
  ${Po}/web/click     {"i":번호} (links 목록의 i, "expect":"글자"로 바뀐 페이지 방지) | {"selector":"CSS"} | {"text":"보이는 글자"}
  ${Po}/web/fill      {"selector":"CSS","value":".."} | {"i":번호,"value":".."}
  ${Po}/web/eval      {"js":"... return 값"}       ${Po}/web/goto {"url":"https://..."}
  JS alert/confirm/prompt: 자동으로 수락하고 답에 "dialogs":[{type,message,action}] 으로 알려 줍니다 (멈추지 않음).
     거절하려면 "dialog":"dismiss" (GET 은 ?dialog=dismiss), 그대로 두려면 "leave".  ${G}/web/dialog 최근 목록,  ${Po}/web/dialog {"accept":true|false,"text":".."}
  앱 안 웹뷰: 모든 web 호출에 ?socket=app (POST 본문은 "socket":"app"), ${G}/web/sockets 로 확인.
     단 2026-12 실측: 틱톡 라이트(포인트)·네이버·네이버페이·타오바오는 웹뷰 디버깅이 꺼져 있어 안 됩니다(404) → ui / screen.jpg
  파일 넣기(네이버폼 첨부 등): ${local ? 'ccd pickle phone POST /push --file <경로> [--name 파일명] [--overwrite]' : `${Po}/push?name=파일명.pdf  본문=파일 바이트 (또는 JSON {"name","b64"})`} → 폰 /sdcard/Download/
     ${G}/files 최근 파일   ${local ? 'ccd pickle phone DELETE ' : `DELETE ${P}`}/files?name=파일명   (크롬 파일 선택 → '다운로드'에서 고름)
순서(앱): ui?compact=1 로 요소 확인 → 할 동작을 batch 로 한 번에 → final 화면으로 결과 확인. screen.png 는 ui로 모를 때만.
순서(웹): /web(?links=1)으로 본문을 한 번에 읽고 click {"i"} / fill / eval 로 조작.
결제·송금·본인인증·계정 비밀번호 입력은 사용자에게 먼저 물어보세요.
`;
    },
  };
}

module.exports = { createAndroid, normalize };
