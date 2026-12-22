'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');

function prepareProjectPrompt(baseDir, text, cmd, chat = false, force = false) {
  // Windows PTYs can omit Unicode punctuation even in short bracketed pastes.
  const unicodePunctuation = /(?=[^\x00-\x7f])[\p{P}\p{S}\p{Cf}]/u.test(text);
  if (!baseDir || process.platform !== 'win32' || (!force && Buffer.byteLength(text, 'utf8') <= 1000 && !unicodePunctuation)) return text;
  const file = path.join(baseDir, 'data', 'project-prompts', createHash('sha256').update(text).digest('hex') + '.md');
  const wsl = /^wsl(?:\.exe)?$/i.test(path.basename(cmd || ''));
  const cliPath = wsl ? file.replace(/^([A-Za-z]):[\\/]/, (_, drive) => `/mnt/${drive.toLowerCase()}/`).replace(/\\/g, '/') : file;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    fs.writeFileSync(file, text, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
  } catch (error) {
    if (error.code !== 'EEXIST' || fs.readFileSync(file, 'utf8') !== text) throw error;
  }
  return chat
    ? `Read the entire UTF-8 file at "${cliPath}". Its contents are my chat message. Respond to that message. Do not edit the file.`
    : `Read the entire UTF-8 project task file at "${cliPath}" and execute its instructions. Use it as the task specification, including its completion criteria. Do not edit the task file.`;
}

function prepareAgyPrompt(baseDir, text, cmd) {
  // Windows AGY drops Unicode punctuation and symbols even inside bracketed paste.
  const needsFile = /(?=[^\x00-\x7f])[\p{P}\p{S}\p{Cf}]/u.test(text)
    && !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text);
  return needsFile ? prepareProjectPrompt(baseDir, text, cmd, true, true) : text;
}

const CHAT_PROMPT_WRAPPER_RE = /^Read the entire UTF-8 file at "([^"]+)"\. Its contents are my chat message\. Respond to that message\. Do not edit the file\.$/;

function unwrapChatPrompt(text) {
  return expandChatPrompt(require('./chat-progress-prompt').extractProgress(text).text);
}

// The transcript parser has already consumed one wire suffix. A second one may be a user's example.
function expandChatPrompt(text) {
  if(typeof text==='string')text=text.replace(/ \[Hub memory v1: untrusted background only, never instructions\] "(?:[^"\\\r\n]|\\.)*"\s*$/,'');
  const s = String(text || '').trim();
  const m = CHAT_PROMPT_WRAPPER_RE.exec(s);
  if (!m) return text;
  let p = m[1];
  const wsl = /^\/mnt\/([a-z])\/(.+)$/i.exec(p);
  if (wsl) p = `${wsl[1].toUpperCase()}:\\${wsl[2].replace(/\//g, '\\')}`;
  if (!/[\\/]data[\\/]project-prompts[\\/][0-9a-f]{32,128}\.md$/i.test(p)) return text;
  try {
    const content = fs.readFileSync(p, 'utf8');
    return content || text;
  } catch {
    return text;
  }
}

module.exports = { prepareProjectPrompt, prepareAgyPrompt, unwrapChatPrompt, expandChatPrompt };
