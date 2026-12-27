'use strict';

const path = require('node:path');
const { exportHubSettings, importHubSettings } = require('./settings-backup');

function createBackupRoutes({ hub, baseDir, send, body, authed, local }) {
  async function handle(p, url, req, res) {
    if (!p.startsWith('/api/system/backup/')) return false;
    if (!authed(req, url)) { send(res, 401, { error: 'bad token' }); return true; }
    const vaultDir = hub?.getVaultDir?.() || (baseDir ? path.join(baseDir, '..', 'vault') : '');

    try {
      if (p === '/api/system/backup/export' && req.method === 'GET') {
        const bundle = exportHubSettings({ baseDir, vaultDir });
        const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
        const json = JSON.stringify(bundle, null, 2);
        res.writeHead(200, {
          'content-type': 'application/json; charset=utf-8',
          'content-disposition': `attachment; filename="agent-cli-hub-backup-${stamp}.json"`,
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
        });
        res.end(json);
        return true;
      }
      if (p === '/api/system/backup/import' && req.method === 'POST') {
        if (!local(req)) { send(res, 403, { ok: false, error: '설정 복원은 로컬 PC에서 실행하세요.' }); return true; }
        const b = await body(req);
        const result = importHubSettings(b?.bundle || b, { baseDir, vaultDir, dryRun: !!b?.dryRun });
        if (!b?.dryRun) hub?.overviewStale?.();
        send(res, 200, result);
        return true;
      }
    } catch (err) {
      send(res, 400, { ok: false, error: err.message || String(err) });
      return true;
    }
    return false;
  }

  return { handle };
}

module.exports = { createBackupRoutes };
