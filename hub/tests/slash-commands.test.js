const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const { discoverSlashCommands } = require('../slash-discovery');
const { createUnifiedVault } = require('../unified-vault');
const { translateJs } = require('../i18n');
const { submitPrompt } = require('../prompt-submission');

test('Hub aliases win over dynamic commands in both UI languages', async () => {
  const source = await fs.readFile(path.join(__dirname, '../public/slash-commands.js'), 'utf8');
  for (const lang of ['ko', 'en']) {
    const context = vm.createContext({ document: { documentElement: { lang } } });
    vm.runInContext(lang === 'en' ? translateJs(source) : source, context);
    vm.runInContext(`
      this.catalog = slashCatalog('codex', ['/schedule', '/prompts:app', '$todo', '$review-change'].map(command => ({ command })));
      this.results = ['/schedule report', '/스케줄 report', '/prompts:app', '/fork', '/model', '/mcp', '/btw'].map(input => hubSlashEntry(slashInput(input).key)?.name);
    `, context);
    assert.deepEqual([...context.results], ['schedule', 'schedule', 'app', 'branch', 'model', 'mcp', 'sidechat']);
    const native = context.catalog.filter(entry => !entry.hub).map(entry => entry.command);
    assert.ok(native.includes('$review-change'));
    for (const conflict of ['/schedule', '/prompts:app', '$todo']) assert.ok(!native.includes(conflict));
  }
});

test('discovery reads sessions’ workspace and CLI homes and skips hidden skills', async () => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'hub-slash-fixture-'));
  const root = path.join(home, 'project');
  const cwd = path.join(root, 'package');
  const configHome = path.join(home, 'alt-codex');
  const put = async (file, text = '') => {
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, text);
  };
  await fs.mkdir(cwd, { recursive: true });
  await put(path.join(root, '.git'), 'gitdir: ../mock');
  await put(path.join(root, '.claude', 'commands', 'project-check.md'));
  await put(path.join(root, '.claude', 'skills', 'private', 'SKILL.md'), '---\nuser-invocable: false\n---\n');
  await put(path.join(root, '.agents', 'skills', 'shared', 'SKILL.md'), '---\nname: shared\n---\n');
  await put(path.join(configHome, 'skills', 'account-check', 'SKILL.md'), '---\nname: account-check\n---\n');
  await put(path.join(configHome, 'prompts', 'obsolete.md'));
  const names = commands => commands.map(command => command.command).sort();
  assert.deepEqual(names(await discoverSlashCommands({ agent: 'claude', cwd, home })), ['/project-check']);
  assert.deepEqual(names(await discoverSlashCommands({ agent: 'codex', cwd, home, configHome })), ['$account-check', '$shared']);
  assert.deepEqual(names(await discoverSlashCommands({ agent: 'agy', cwd, home })), ['/shared']);
  await put(path.join(root, '.claude', 'commands', 'added-later.md'));
  assert.deepEqual(names(await discoverSlashCommands({ agent: 'claude', cwd, home })), ['/added-later', '/project-check']);
});

test('native slash submits once when the CLI opens a selection menu', async () => {
  const writes = [];
  const frames = ['› Ask Codex to do anything', '› /permissions', 'Permissions\n› Read Only\nenter select · esc back'];
  await submitPrompt({
    text: '/permissions', nativeSlash: true,
    read: () => ({ screen: frames[writes.length] }),
    write: key => writes.push(key), guard() {}, sleep() {}, waitFor: check => check(),
  });
  assert.deepEqual(writes, ['/permissions', '\r']);
});

test('Vault removal and target changes exclude remaining local skill copies from the picker', async () => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'hub-slash-vault-'));
  const vault = createUnifiedVault({ repoRoot: home, homeDir: home });
  const name = 'test-skill';
  const content = `---\nname: ${name}\n---\n`;
  const local = path.join(home, '.codex', 'skills', name, 'SKILL.md');
  await fs.mkdir(path.dirname(local), { recursive: true });
  await fs.writeFile(local, content);
  const discover = () => discoverSlashCommands({ agent: 'codex', home, excludedSkills: vault.slashSkillExclusions('codex') });
  assert.equal((await discover())[0].command, '$test-skill');
  vault.saveSkill({ name, content, targets: ['claude'] });
  assert.deepEqual(await discover(), []);
  vault.deleteSkill(name);
  assert.equal(await fs.readFile(local, 'utf8'), content);
  assert.deepEqual(await discover(), []);
  assert.equal(vault.gatherFromClis().state.skills.some(skill => skill.name === name), false);
  vault.importFromCli({ cli: 'codex', skills: [name] });
  assert.deepEqual(await discover(), []);
  await assert.rejects(fs.stat(local), { code: 'ENOENT' });
  vault.saveSkill({ name, enabled: true, targets: ['codex'] });
  vault.syncToClis({ clis: ['codex'] });
  assert.equal((await discover())[0].command, '$test-skill');
});

test('custom slash snippets and /snippet Hub command work across CLIs and needs-input patterns detect approval prompts', async () => {
  const { sessionStartupBlock } = require('../term-manager');
  assert.equal(sessionStartupBlock('Allow once to edit file.js'), 'permission');
  assert.equal(sessionStartupBlock('Continue with changes? [y/N]'), 'confirmation');

  const source = await fs.readFile(path.join(__dirname, '../public/slash-commands.js'), 'utf8');
  const context = vm.createContext({ document: { documentElement: { lang: 'ko' } } });
  vm.runInContext(source, context);
  vm.runInContext(`
    this.snippetCmd = hubSlashEntry('스니펫')?.name;
    this.enSnippetCmd = hubSlashEntry('snippet')?.name;
    this.catalog = slashCatalog('claude', [{ command: '/테스트커밋', description: '테스트 후 커밋', snippet: 'npm test', customSnippet: true }]);
  `, context);
  assert.equal(context.snippetCmd, 'snippet');
  assert.equal(context.enSnippetCmd, 'snippet');
  assert.ok(context.catalog.some(item => item.command === '/테스트커밋' && item.snippet === 'npm test'));
});

test('composable slash classification and order-independent /before /after /plan parsing', async () => {
  const slashSrc = await fs.readFile(path.join(__dirname, '../public/slash-commands.js'), 'utf8');
  const ccSrc = await fs.readFile(path.join(__dirname, '../public/chat-composer.js'), 'utf8');
  const start = ccSrc.indexOf('function parseChatDirectRequest(');
  const end = ccSrc.indexOf('\nfunction mountChatComposer(');
  const ctx = vm.createContext({
    document: { documentElement: { lang: 'ko' } },
    window: { __hubDelegationConfig: { allowedAgents: ['codex', 'agy'] } },
  });
  vm.runInContext(slashSrc, ctx);
  vm.runInContext(ccSrc.slice(start, end), ctx);

  assert.equal(ctx.isComposableSlash('/before'), true);
  assert.equal(ctx.isComposableSlash('/after'), true);
  assert.equal(ctx.isComposableSlash('/plan'), true);
  assert.equal(ctx.isComposableSlash('/clear'), false);
  assert.equal(ctx.isComposableSlash('/usage'), false);
  assert.equal(ctx.isComposableSlash('/compare'), false);

  const both = ctx.parseChatDirectRequest('/before @codex /after @claude 인증 리팩토링', 'agy');
  assert.equal(both.pipeline, 'before-after');
  assert.equal(JSON.stringify(both.targets), JSON.stringify(['codex']));
  assert.equal(JSON.stringify(both.afterTargets), JSON.stringify(['claude']));
  assert.equal(both.question, '인증 리팩토링');

  const planFirst = ctx.parseChatDirectRequest('/plan /before 캐시 구조 설계', 'claude');
  assert.equal(planFirst.pipeline, 'before');
  assert.equal(planFirst.question, '캐시 구조 설계');
  assert.equal(planFirst.sessionQuestion, '/plan 캐시 구조 설계');

  const beforeFirst = ctx.parseChatDirectRequest('/before /plan 캐시 구조 설계', 'claude');
  assert.equal(beforeFirst.pipeline, 'before');
  assert.equal(beforeFirst.question, '캐시 구조 설계');
  assert.equal(beforeFirst.sessionQuestion, '/plan 캐시 구조 설계');

  const badMix = ctx.parseChatDirectRequest('/usage /before 작업', 'claude');
  assert.equal(badMix.invalid, true);
});
