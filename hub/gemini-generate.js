'use strict';

const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const API_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const modelId = id => typeof id === 'string' && /^gemini-[a-z0-9.-]{1,100}$/.test(id);

async function geminiModels(key, fetcher = fetch) {
  const response = await fetcher(`${API_BASE}?pageSize=1000`, {
    headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(7000), redirect: 'error',
  });
  if (!response.ok) return [];
  const { models = [] } = await response.json();
  return models.flatMap(item => {
    const id = item.name?.replace(/^models\//, '');
    return modelId(id) && item.supportedGenerationMethods?.includes('generateContent')
      && /-(?:flash|pro)(?:-|$)/.test(id) && !/-(?:image|tts|audio|live|robotics)(?:-|$)/.test(id)
      ? [{ id, label: item.displayName || id }] : [];
  });
}

const contentText = content => content?.parts?.filter(part => !part.thought && typeof part.text === 'string')
  .map(part => part.text).join('') || '';

async function generateGemini({ key, model, contents, fetcher = fetch, signal, instruction, onText, onUsage }) {
  const body = JSON.stringify({ contents, ...(instruction && { systemInstruction: { parts:[{text:instruction}] } }) });
  const method = onText ? 'streamGenerateContent?alt=sse' : 'generateContent';
  if (Buffer.byteLength(body) > 20_000_000) throw new Error('Gemini 요청 용량이 20MB를 초과합니다.');
  const response = await fetcher(`${API_BASE}/${model}:${method}`, {
    method: 'POST',
    headers: { 'x-goog-api-key': key, 'content-type': 'application/json' },
    body,
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(120_000)]) : AbortSignal.timeout(120_000),
    redirect: 'error',
  }).catch(() => { throw new Error('Gemini API에 연결할 수 없거나 응답 시간이 초과됐습니다.'); });
  if (!response.ok) throw new Error(`Gemini API 요청에 실패했습니다 (HTTP ${response.status}).`);
  if (onText) return require('./gemini-stream').streamGemini(response,onText,onUsage);
  const result = await response.json().catch(() => null);
  if (result?.usageMetadata) onUsage?.(result.usageMetadata);
  const content = result?.candidates?.[0]?.content;
  if (!contentText(content).trim()) throw new Error('Gemini API에서 표시할 텍스트 응답을 받지 못했습니다.');
  return { ...content, role: 'model' };
}

module.exports = { DEFAULT_MODEL, contentText, generateGemini, geminiModels, modelId };
