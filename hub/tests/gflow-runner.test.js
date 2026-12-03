'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { getGflowCliOptions, isVideoModel, buildGflowArgs } = require('../gflow-runner');

test('gflow-runner exposes image/video models and builds exact CLI arguments', () => {
  const opts = getGflowCliOptions();
  assert.equal(opts.defaultModel, 'nano2');
  assert.ok(opts.models.some((m) => m.id === 'nano2'));
  assert.ok(opts.models.some((m) => m.id === 'omni-1.2-flash'));
  assert.equal(isVideoModel('nano2'), false);
  assert.equal(isVideoModel('veo-lite'), true);

  const img = buildGflowArgs({ prompt: 'a sunset', model: 'nano-pro', aspect: '1:1', profile: 'pkm08112@gmail.com', outDir: '/tmp/out' });
  assert.equal(img.video, false);
  assert.deepEqual(img.args, ['image', 'generate', 'a sunset', '--model', 'nano-pro', '--aspect', '1:1', '--out', '/tmp/out', '--json', '--profile', 'pkm08112@gmail.com']);

  const vid = buildGflowArgs({ prompt: 'pan shot', model: 'veo-fast', aspect: '1:1', profile: 'pkm08112@gmail.com', outDir: '/tmp/vid' });
  assert.equal(vid.video, true);
  assert.equal(vid.aspect, '16:9'); // Video clamps unsupported 1:1 to 16:9
  assert.deepEqual(vid.args, ['video', 'generate', 'pan shot', '--model', 'veo-fast', '--aspect', '16:9', '--out-dir', '/tmp/vid', '--json', '--profile', 'pkm08112@gmail.com']);
});

test('Flow passes spaced image paths intact and requires valid attachments', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'flow refs '));
  const image = path.join(dir, 'reference image.png');
  fs.writeFileSync(image, '');
  t.after(() => { fs.unlinkSync(image); fs.rmdirSync(dir); });
  const refPaths = [image];
  const input = { prompt: 'Show this screen', outDir: dir, refPaths };
  assert.deepEqual(buildGflowArgs({ ...input, model: 'veo-quality' }).args.slice(-2), ['--initial-frame', image]);
  assert.deepEqual(buildGflowArgs({ ...input, model: 'veo-fast', refPaths: [`"${image}"`] }).args.slice(-2), ['--ref', image]);
  assert.throws(() => buildGflowArgs({ ...input, model: 'veo-quality', refPaths: [image, image] }), /Veo Quality/);
  assert.throws(() => buildGflowArgs({ ...input, refPaths: [path.join(dir, 'missing.png')] }), /PNG/);
});
