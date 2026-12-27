'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createGeminiImages } = require('../gemini-chat-images');
const { geminiModels } = require('../gemini-generate');

test('upload references become image bytes and only allowed paths can be attached', t => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'hub-gemini-image-'));
  const uploads = path.join(folder, 'uploads');
  const file = path.join(uploads, 'image.png');
  const external = path.join(folder, 'external.png');
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLttAAAAABJRU5ErkJggg==', 'base64');
  fs.mkdirSync(uploads);
  fs.writeFileSync(file, png);
  fs.writeFileSync(external, png);
  t.after(() => {
    fs.unlinkSync(file);
    fs.unlinkSync(external);
    fs.rmdirSync(uploads);
    fs.rmdirSync(folder);
  });
  const images = createGeminiImages(folder);
  const input = images.input(`"${file}" Describe this`, [file]);
  assert.equal(input.text, 'Describe this');
  assert.deepEqual(input.attachments, [{ path: file, name: 'image.png' }]);
  const turn = { role: 'user', parts: [{ text: input.text }], attachments: input.attachments };
  assert.deepEqual(images.toWire([turn]), [{ role: 'user', parts: [
    { text: 'Describe this' }, { inlineData: { mimeType: 'image/png', data: png.toString('base64') } },
  ] }]);
  assert.equal(images.resolve(external), null);
  assert.throws(() => images.input('', [external]));
  assert.deepEqual(images.read(images.resolve(file)), png);
});

test('Gemini model choices include compatible generation models only', async () => {
  const model = (id, method = 'generateContent') => ({ name: 'models/' + id, displayName: id, supportedGenerationMethods: [method] });
  const results = await geminiModels('fixture-key', async (_url, req) => {
    assert.equal(req.headers['x-goog-api-key'], 'fixture-key');
    return Response.json({ models: [model('gemini-3.5-flash-lite'), model('gemini-3.8-flash-tts'),
      model('gemini-3.1-flash-image'), model('gemini-3.1-pro-preview'), model('gemini-3.5-flash', 'embedContent')] });
  });
  assert.deepEqual(results.map(item => item.id), ['gemini-3.5-flash-lite', 'gemini-3.1-pro-preview']);
});
