'use strict';

// Naver Mail IMAP/SMTP connector using Python stdlib (imaplib / smtplib / email).
// Credentials are stored only in data/secrets/naver-mail.json and never returned to UI/LLM.

const { execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);

const PY_LIST_SCRIPT = `
import email, imaplib, json, os, ssl, sys
from email.header import decode_header

def dec(val):
    if not val:
        return ''
    parts = []
    for chunk, enc in decode_header(val):
        if isinstance(chunk, bytes):
            parts.append(chunk.decode(enc or 'utf-8', errors='replace'))
        else:
            parts.append(str(chunk))
    return ''.join(parts)

cfg = json.loads(os.environ['NAVER_MAIL_CFG'])
req = json.loads(sys.stdin.read() or '{}')
limit = max(1, min(int(req.get('limit') or 10), 25))
folder = req.get('folder') or 'INBOX'
query = str(req.get('query') or '').strip().lower()

M = imaplib.IMAP4_SSL('imap.naver.com', 993, ssl_context=ssl.create_default_context(), timeout=15)
try:
    M.login(cfg['email'], cfg['appPassword'])
    if req.get('checkConnection'):
        print(json.dumps({'ok': True}))
        sys.exit(0)
    M.select(folder, readonly=True)
    typ, data = M.search(None, 'ALL')
    ids = data[0].split() if typ == 'OK' and data and data[0] else []
    items = []
    for uid in reversed(ids[-60:]):
        t2, msg_data = M.fetch(uid, '(FLAGS BODY.PEEK[HEADER.FIELDS (FROM TO SUBJECT DATE)])')
        if t2 != 'OK' or not msg_data:
            continue
        raw_hdr = b''
        flags_raw = b''
        for part in msg_data:
            if isinstance(part, tuple):
                flags_raw += part[0] or b''
                raw_hdr += part[1] or b''
        msg = email.message_from_bytes(raw_hdr)
        subj = dec(msg.get('Subject', '')) or '(제목 없음)'
        frm = dec(msg.get('From', ''))
        dt = dec(msg.get('Date', ''))
        if query and query not in subj.lower() and query not in frm.lower():
            continue
        unread = b'\\\\Seen' not in flags_raw
        items.append({
            'id': uid.decode('ascii', errors='ignore'),
            'from': frm,
            'subject': subj,
            'date': dt,
            'unread': unread,
        })
        if len(items) >= limit:
            break
    print(json.dumps({'ok': True, 'items': items}, ensure_ascii=False))
finally:
    try:
        M.logout()
    except Exception:
        pass
`;

const PY_SEND_SCRIPT = `
import json, os, smtplib, sys
from email.message import EmailMessage

cfg = json.loads(os.environ['NAVER_MAIL_CFG'])
req = json.loads(sys.stdin.read() or '{}')
to_addr = str(req.get('to') or '').strip()
if not to_addr:
    raise SystemExit('수신자(to)가 필요합니다.')

msg = EmailMessage()
msg['From'] = cfg['email']
msg['To'] = to_addr
msg['Subject'] = str(req.get('subject') or '(제목 없음)').strip()
msg.set_content(str(req.get('body') or ''))

with smtplib.SMTP_SSL('smtp.naver.com', 465, timeout=15) as S:
    S.login(cfg['email'], cfg['appPassword'])
    S.send_message(msg)

print(json.dumps({'ok': True}, ensure_ascii=False))
`;

function createNaverMail({ baseDir, pythonBin = 'python' }) {
  const SECRETS = path.join(baseDir, 'data', 'secrets');
  const FILE = path.join(SECRETS, 'naver-mail.json');
  let authFailedFor = null;

  const readCfg = () => {
    try {
      const j = JSON.parse(fs.readFileSync(FILE, 'utf8'));
      return j?.email && j?.appPassword ? j : null;
    } catch {
      return null;
    }
  };

  function status() {
    const cfg = readCfg();
    return {
      connected: Boolean(cfg),
      authFailed: Boolean(authFailedFor && cfg?.updatedAt === authFailedFor),
      email: cfg?.email || null,
      updatedAt: cfg?.updatedAt || null,
    };
  }

  function validateConfig({ email, appPassword }) {
    const cleanEmail = String(email || '').trim();
    const cleanPass = String(appPassword || '').trim();
    if (!cleanEmail || !cleanEmail.includes('@')) throw new Error('올바른 네이버 메일 주소를 입력하세요.');
    if (!cleanPass) throw new Error('네이버 앱 비밀번호를 입력하세요.');
    return { email: cleanEmail, appPassword: cleanPass };
  }

  function saveConfig(input) {
    const cfg = validateConfig(input);
    fs.mkdirSync(SECRETS, { recursive: true });
    const tmp = `${FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({
      ...cfg,
      updatedAt: new Date().toISOString(),
    }, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, FILE);
    authFailedFor = null;
    return status();
  }

  function disconnect() {
    try { fs.unlinkSync(FILE); } catch {}
    return { ok: true };
  }

  async function runPy(script, payload, cfg = readCfg()) {
    if (!cfg) {
      const err = new Error('네이버 메일이 연결되지 않았습니다.');
      err.code = 'NOT_CONNECTED';
      throw err;
    }
    return new Promise((resolve, reject) => {
      const child = execFile(
        pythonBin,
        ['-c', script],
        {
          windowsHide: true,
          timeout: 20000,
          maxBuffer: 2 * 1024 * 1024,
          env: { ...process.env, PYTHONIOENCODING: 'utf-8', NAVER_MAIL_CFG: JSON.stringify(cfg) },
        },
        (err, stdout, stderr) => {
          if (err) {
            const rawErr = (stderr || err.message || '네이버 메일 처리 실패').trim();
            if (/Authentication failed|\[AUTH\]|SMTPAuthenticationError/i.test(rawErr)) {
              return reject(Object.assign(new Error('네이버 메일 인증 실패: 이메일·앱 비밀번호 또는 네이버 메일 [환경설정 → POP3/IMAP 사용 허용]을 확인하세요.'), { code: 'NAVER_AUTH_FAILED' }));
            }
            return reject(new Error(rawErr));
          }
          try {
            resolve(JSON.parse(stdout || '{}'));
          } catch {
            reject(new Error('네이버 메일 응답을 해석할 수 없습니다.'));
          }
        },
      );
      child.stdin?.end(JSON.stringify(payload || {}));
    });
  }

  async function listMessages({ limit = 10, query = '', folder = 'INBOX' } = {}) {
    const cfg = readCfg();
    try {
      const result = await runPy(PY_LIST_SCRIPT, { limit, query, folder }, cfg);
      if (authFailedFor === cfg?.updatedAt) authFailedFor = null;
      return result;
    } catch (error) {
      if (error.code === 'NAVER_AUTH_FAILED') authFailedFor = cfg?.updatedAt || null;
      throw error;
    }
  }

  async function connect(input) {
    const cfg = validateConfig(input);
    const result = await runPy(PY_LIST_SCRIPT, { checkConnection: true }, cfg);
    if (result.ok !== true) throw new Error('네이버 메일 응답을 해석할 수 없습니다.');
    return saveConfig(cfg);
  }

  async function sendMessage({ to, subject, body }) {
    return await runPy(PY_SEND_SCRIPT, { to, subject, body });
  }

  return {
    status,
    connect,
    saveConfig,
    disconnect,
    listMessages,
    sendMessage,
  };
}

module.exports = { createNaverMail };
