'use strict';

const path = require('node:path');
const fs = require('node:fs');
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');

// Only the private copy may launch the isolated project. The endpoint returns fixed test data.
module.exports = async function setup() {
  const f = await require('./side-hub-process.cjs')();
  const api = await require('./project-loopback-provider.cjs')();
  const llm = { url: api.url, agentModel: 'write', model: 'check', fastModel: 'plan' };
  const repo = path.join(f.home, 'work');
  const close = async () => {
    api.close();
    assert.equal((await f.host()).terms.length, 0);
    await f.close();
    const tmp = fs.realpathSync(require('node:os').tmpdir());
    const home = fs.realpathSync(f.home);
    if (path.dirname(home) === tmp && /^side-hub-[\w-]{6}$/.test(path.basename(home)) && home === f.home) {
      fs.rmSync(home, { recursive: true, force: true, maxRetries: 4 });
    }
  };
  try {
    assert.ok(Number(new URL(f.url).port) > 10240);
    const config = { remote: 'off', consoles: false, lang: 'ko', llm };
    fs.writeFileSync(path.join(f.cwd, 'config.json'), JSON.stringify(config));
    Object.assign(f.env, { CCD_AUTOPILOT: '1', npm_config_offline: 'true', npm_config_update_notifier: 'false' });
    fs.mkdirSync(repo);
    const git = require('./project-benchmark-repo.cjs')(repo);
    fs.writeFileSync(path.join(repo, 'package.json'), JSON.stringify({ scripts: { test: 'node verify.cjs' } }));
    fs.writeFileSync(path.join(repo, 'verify.cjs'), [
      "const fs = require('node:fs');",
      "const files = fs.readdirSync('.').filter(f => f.endsWith('.txt'));",
      "if (!files.length || files.some(f => fs.readFileSync(f,'utf8') !== 'verified-' + f)) throw Error('file mismatch');",
    ].join('\n'));
    git(repo, 'add', 'package.json', 'verify.cjs');
    git(repo, 'commit', '-qm', 'fixture');
    assert.ok((await f.boot()).features.projectExecutionV3);
    async function until(check) {
      const deadline = Date.now() + 30000;
      while (Date.now() < deadline) {
        const [p] = (await f.api('projects')).projects;
        assert.ok(!p.tasks.some(t => t.reviewPaused || t.launchBlock));
        if (check(p.tasks)) return p;
        await delay(100);
      }
      throw Error('Expected project state was not reached');
    }
    return { repo, api, call: f.api, until, close };
  } catch (error) {
    await close();
    throw error;
  }
};
