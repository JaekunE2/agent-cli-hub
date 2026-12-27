'use strict';
// Local stdio MCP bridge for Google's official Gemini Notebook MCP (https://notebook.googleapis.com/mcp).
// Automatically refreshes OAuth 2.0 access tokens from ADC / ~/.agent-cli-hub/gcp-notebook-client.json.
const readline = require('node:readline');
const { callMcp } = require('./oauth');

const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });

function writeMessage(obj) {
  process.stdout.write(JSON.stringify(obj) + '\n');
}

rl.on('line', async (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;
  let msg;
  try {
    msg = JSON.parse(trimmed);
  } catch {
    return;
  }
  const { id, method, params } = msg;
  // Notifications (no id) do not require a JSON-RPC response
  if (id === undefined || id === null) return;

  try {
    if (method === 'ping') {
      writeMessage({ jsonrpc: '2.0', id, result: {} });
      return;
    }
    const result = await callMcp(method, params || {}, id);
    writeMessage({ jsonrpc: '2.0', id, result });
  } catch (err) {
    writeMessage({
      jsonrpc: '2.0',
      id,
      error: { code: -32603, message: err?.message || 'Gemini Notebook MCP bridge error' },
    });
  }
});
