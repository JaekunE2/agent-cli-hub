'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const {
  createGoogleBenefitsService,
  parseColabUsageText,
  parseGflowCreditsList,
  parseCcuInfoPayload,
} = require('../google-benefits');

test('parsers extract numeric Colab CCU, ccu-info JSON, and multi-account gflow credits', () => {
  assert.deepEqual(parseColabUsageText('Balance: 184.5 compute units\nBurn rate: 1.9/h'), { balance: 184.5, burnRate: 1.9 });
  assert.deepEqual(parseCcuInfoPayload(")]}'\n{\"currentBalance\": 992.25, \"consumptionRateHourly\": 0}"), { balance: 992.25, burnRate: 0 });
  const m = parseGflowCreditsList('pkm08112@gmail.com: 1,000 credits\narscabar@gmail.com: 24,500 credits');
  assert.equal(m.get('pkm08112@gmail.com'), 1000);
  assert.equal(m.get('arscabar@gmail.com'), 24500);
});

test('createGoogleBenefitsService aggregates Colab CCU, Flow credits, and BigQuery Dev credits per AGY account', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-gben-'));
  try {
    const adcDir = path.join(dir, 'data', 'google-profiles', 'alice@gmail.com');
    fs.mkdirSync(adcDir, { recursive: true });
    fs.writeFileSync(path.join(adcDir, 'adc.json'), JSON.stringify({
      client_id: 'cid', client_secret: 'csec', refresh_token: 'rtok-secret',
    }));

    const fetcher = async (url) => {
      const s = String(url);
      if (s.includes('oauth2.googleapis.com/token')) {
        return { ok: true, json: async () => ({ access_token: 'tok-123' }) };
      }
      if (s.includes('colab.research.google.com/tun/m/ccu-info')) {
        return { ok: true, text: async () => ")]}'\n{\"currentBalance\": 215.5, \"consumptionRateHourly\": 0}" };
      }
      if (s.includes('bigquery.googleapis.com')) {
        return { ok: true, json: async () => ({ rows: [{ f: [{ v: '14.25' }, { v: '-14.25' }] }] }) };
      }
      return { ok: false, status: 404, text: async () => '' };
    };
    const execFn = async (cmd, args) => {
      if (String(cmd).toLowerCase().includes('gflow') && args[0] === '--version') return { ok: true, stdout: '0.5.0', stderr: '' };
      if (String(cmd).toLowerCase().includes('gflow') && args[0] === 'credits') {
        return { ok: true, stdout: JSON.stringify([{ email: 'alice@gmail.com', credits: 23400 }]), stderr: '' };
      }
      return { ok: false, stdout: '', stderr: 'not installed' };
    };

    const svc = createGoogleBenefitsService({ baseDir: dir, fetcher, execFn });
    const saved = svc.updateAccountConfig('alice@gmail.com', {
      tier: 'ultra20',
      bqProject: 'my-proj',
      bqTable: 'my-proj.billing.gcp_billing_export_v1_demo',
    });
    assert.equal(saved.monthlyUsd, 100);
    assert.equal(saved.adcConfigured, true);
    assert.doesNotMatch(JSON.stringify(saved), /rtok-secret/);

    const res = await svc.refresh(['alice@gmail.com'], { force: true });
    const a = res.accounts['alice@gmail.com'];
    assert.equal(a.colab.ok, true);
    assert.equal(a.colab.balance, 215.5);
    assert.equal(a.flow.ok, true);
    assert.equal(a.flow.balance, 23400);
    assert.equal(a.devCredits.ok, true);
    assert.equal(a.devCredits.usedUsd, 14.25);
    assert.equal(a.devCredits.remainingUsd, 85.75);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('installTool installs allowlisted CLIs safely and rejects unknown tool names', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-gben-inst-'));
  try {
    const calls = [];
    const execFn = async (cmd, args) => {
      calls.push([cmd, args]);
      if (cmd === 'python') return { ok: true, stdout: 'Successfully installed gflow-cli', stderr: '' };
      if (String(cmd).toLowerCase().includes('gflow') && args[0] === '--version') return { ok: true, stdout: '0.5.0', stderr: '' };
      return { ok: false, stdout: '', stderr: '' };
    };
    const svc = createGoogleBenefitsService({ baseDir: dir, execFn });
    await assert.rejects(() => svc.installTool('evil-pkg'), /지원하지 않는 도구/);
    const out = await svc.installTool('gflow');
    assert.equal(out.ok, true);
    assert.equal(out.cli.gflow, true);
    assert.deepEqual(calls[0], ['python', ['-m', 'pip', 'install', '--user', 'gflow-cli']]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
