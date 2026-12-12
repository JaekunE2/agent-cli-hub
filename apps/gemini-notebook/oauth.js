'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);
const MCP_URL = 'https://notebook.googleapis.com/mcp';
const DEFAULT_PROJECT = process.env.GEMINI_NOTEBOOK_PROJECT || 'cli-hub-515601';

let cachedToken = '';
let cachedExpiry = 0;

function readJsonSafe(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

function getAdcPath() {
  if (process.env.GOOGLE_APPLICATION_CREDENTIALS && fs.existsSync(process.env.GOOGLE_APPLICATION_CREDENTIALS)) {
    return process.env.GOOGLE_APPLICATION_CREDENTIALS;
  }
  const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
  return path.join(appData, 'gcloud', 'application_default_credentials.json');
}

function getClientConfig() {
  const clientFile = path.join(os.homedir(), '.agent-cli-hub', 'gcp-notebook-client.json');
  const raw = readJsonSafe(clientFile);
  return raw?.installed || raw?.web || null;
}

function getProjectId() {
  const adc = readJsonSafe(getAdcPath());
  return process.env.GEMINI_NOTEBOOK_PROJECT || adc?.quota_project_id || DEFAULT_PROJECT;
}

async function refreshWithOAuth() {
  const adc = readJsonSafe(getAdcPath());
  const client = getClientConfig();
  const refreshToken = adc?.refresh_token;
  const clientId = adc?.client_id || client?.client_id;
  const clientSecret = adc?.client_secret || client?.client_secret;
  if (!refreshToken || !clientId || !clientSecret) return null;

  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token',
  });
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`OAuth token refresh failed (${res.status}): ${text.slice(0, 200)}`);
  }
  const data = await res.json();
  if (!data?.access_token) throw new Error('OAuth response missing access_token');
  cachedToken = data.access_token;
  cachedExpiry = Date.now() + Math.max(60, Number(data.expires_in || 3600) - 120) * 1000;
  return cachedToken;
}

async function fallbackGcloudToken() {
  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const gcloud = path.join(localAppData, 'Google', 'Cloud SDK', 'google-cloud-sdk', 'bin', 'gcloud.cmd');
  const bin = fs.existsSync(gcloud) ? gcloud : 'gcloud';
  const { stdout } = await execFileAsync(bin, ['auth', 'application-default', 'print-access-token'], {
    windowsHide: true,
    timeout: 15000,
    shell: process.platform === 'win32',
  });
  const tok = String(stdout || '').trim();
  if (!tok) throw new Error('Failed to obtain gcloud access token');
  cachedToken = tok;
  cachedExpiry = Date.now() + 30 * 60 * 1000;
  return cachedToken;
}

async function getAccessToken(forceRefresh = false) {
  if (!forceRefresh && cachedToken && Date.now() < cachedExpiry) {
    return cachedToken;
  }
  try {
    const tok = await refreshWithOAuth();
    if (tok) return tok;
  } catch (err) {
    try {
      return await fallbackGcloudToken();
    } catch {
      throw err;
    }
  }
  return fallbackGcloudToken();
}

async function callMcp(method, params = {}, reqId = 1, retryAuth = true) {
  const token = await getAccessToken(false);
  const projectId = getProjectId();
  const res = await fetch(MCP_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'x-goog-user-project': projectId,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: reqId, method, params }),
    signal: AbortSignal.timeout(25000),
  });
  if (res.status === 401 && retryAuth) {
    await getAccessToken(true);
    return callMcp(method, params, reqId, false);
  }
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`MCP HTTP ${res.status}: ${text.slice(0, 300)}`);
  }
  const json = JSON.parse(text);
  if (json.error) {
    throw new Error(json.error.message || JSON.stringify(json.error));
  }
  return json.result;
}

async function callTool(name, args = {}) {
  const result = await callMcp('tools/call', { name, arguments: args }, Date.now());
  if (result?.isError) {
    const msg = result?.content?.map((c) => c.text).filter(Boolean).join('\n') || 'MCP tool error';
    throw new Error(msg);
  }
  if (result?.structuredContent !== undefined) return result.structuredContent;
  const txt = result?.content?.find((c) => c.type === 'text')?.text;
  if (txt) {
    try { return JSON.parse(txt); } catch { return { text: txt }; }
  }
  return result;
}

module.exports = {
  MCP_URL,
  getProjectId,
  getAccessToken,
  callMcp,
  callTool,
};
