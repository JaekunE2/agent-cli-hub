'use strict';

// A transport chunk may split JSON, a multibyte character, or even the blank SSE line.
async function streamGemini(response, onText, usage) {
  const decoder = new TextDecoder(), parts = [];
  let pending = '', finish, total = 0;
  function consume(block) {
    const data = block.split(/\r?\n/).filter(line => line.startsWith('data:'))
      .map(line=>line.slice(5).trimStart()).join('\n');
    if (!data || data === '[DONE]') return;
    let event;
    try { event = JSON.parse(data); }
    catch { throw Error('Gemini 응답 스트림이 올바르지 않습니다.'); }
    if (event.usageMetadata) usage?.(event.usageMetadata);
    if (event.error || event.promptFeedback?.blockReason) throw Error('Gemini가 요청을 완료하지 못했습니다.');
    const candidate = event.candidates?.[0];
    if (candidate?.finishReason) finish = candidate.finishReason;
    for (const part of candidate?.content?.parts || []) {
      if (typeof part.text !== 'string' || part.thought) continue;
      onText(part.text);
      parts.push(part.text);
    }
  }
  for await (const chunk of response.body) {
    total += chunk.length;
    if (total > 20_000_000) throw Error('Gemini 응답 용량이 20MB를 초과합니다.');
    pending += decoder.decode(chunk,{stream:true});
    const blocks = pending.split(/\r?\n\r?\n/);
    pending = blocks.pop();
    for (const block of blocks) consume(block);
  }
  consume(pending + decoder.decode());
  if (finish !== 'STOP') throw Error('Gemini 응답이 정상적으로 끝나지 않았습니다.');
  return { role:'model', parts:[{text:parts.join('')}] };
}
module.exports = { streamGemini };
