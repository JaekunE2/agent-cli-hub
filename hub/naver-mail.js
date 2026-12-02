'use strict';

// Naver Mail IMAP/SMTP connector using Python stdlib (imaplib / smtplib / email).
// Credentials are stored only in data/secrets/naver-mail.json and never returned to UI/LLM.

const { execFile } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);

const PY_LIST_SCRIPT = `
import email, imaplib, json, os, sys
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

M = imaplib.IMAP4_SSL('imap.naver.com', 993)
try:
    M.login(cfg['email'], cfg['appPassword'])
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
      email: cfg?.email || null,
      updatedAt: cfg?.updatedAt || null,
    };
  }

  function saveConfig({ email, appPassword }) {
    const cleanEmail = String(email || '').trim();
    const cleanPass = String(appPassword || '').trim();
    if (!cleanEmail || !cleanEmail.includes('@')) throw new Error('올바른 네이버 메일 주소를 입력하세요.');
    if (!cleanPass) throw new Error('네이버 앱 비밀번호를 입력하세요.');
    fs.mkdirSync(SECRETS, { recursive: true });
    const tmp = `${FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({
      email: cleanEmail,
      appPassword: cleanPass,
      updatedAt: new Date().toISOString(),
    }, null, 2));
    fs.renameSync(tmp, FILE);
    return status();
  }

  function disconnect() {
    try { fs.unlinkSync(FILE); } catch {}
    return { ok: true };
  }

  async function runPy(script, payload) {
    const cfg = readCfg();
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
            return reject(new Error((stderr || err.message || '네이버 메일 처리 실패').trim()));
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
    return await runPy(PY_LIST_SCRIPT, { limit, query, folder });
  }

  async function sendMessage({ to, subject, body }) {
    return await runPy(PY_SEND_SCRIPT, { to, subject, body });
  }

  return {
    status,
    saveConfig,
    disconnect,
    listMessages,
    sendMessage,
  };
}

module.exports = { createNaverMail };
