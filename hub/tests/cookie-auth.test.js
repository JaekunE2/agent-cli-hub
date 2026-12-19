'use strict';

const assert = require('node:assert/strict');
const { test } = require('node:test');
const crypto = require('node:crypto');
const { isAllowedRuleRel } = require('../routes-workspace-prefs');

test('workspace rules path validator blocks traversal and allows standard rule files', () => {
  assert.equal(isAllowedRuleRel('AGENTS.md'), true);
  assert.equal(isAllowedRuleRel('CLAUDE.md'), true);
  assert.equal(isAllowedRuleRel('GEMINI.md'), true);
  assert.equal(isAllowedRuleRel('.cursorrules'), true);
  assert.equal(isAllowedRuleRel('.cursor/rules/team.mdc'), true);
  assert.equal(isAllowedRuleRel('.cursor/rules/style.md'), true);
  assert.equal(isAllowedRuleRel('../AGENTS.md'), false);
  assert.equal(isAllowedRuleRel('.cursor/rules/../../secret.txt'), false);
  assert.equal(isAllowedRuleRel('package.json'), false);
});

test('derived HttpOnly session cookie uses constant-time HMAC distinct from raw token', () => {
  const rawToken = 'deadbeef0123456789abcdef';
  const cookieToken = crypto.createHmac('sha256', rawToken).update('hub-session-cookie').digest('hex');
  assert.notEqual(cookieToken, rawToken);
  assert.equal(cookieToken.length, 64);

  const check = (cookieHeader) => {
    for (const part of String(cookieHeader || '').split(';')) {
      const eq = part.indexOf('=');
      if (eq < 0) continue;
      if (part.slice(0, eq).trim() !== 'hub_tok') continue;
      const v = part.slice(eq + 1).trim();
      if (v.length !== cookieToken.length) return false;
      return crypto.timingSafeEqual(Buffer.from(v, 'utf8'), Buffer.from(cookieToken, 'utf8'));
    }
    return false;
  };
  assert.equal(check(`other=1; hub_tok=${cookieToken}`), true);
  assert.equal(check(`hub_tok=${rawToken}`), false);
  assert.equal(check(''), false);
});
