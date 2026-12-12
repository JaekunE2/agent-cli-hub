'use strict';

// A one-line ASCII suffix also works in unmanaged consoles. It expires with this turn.
function progressInstruction(id) {
  return `[Hub SMART ${id}] For THIS request only: at meaningful changes (~10% or new stage, not per tool), emit a standalone line [[HUB_PROGRESS|${id}|N|brief status in user's language]]. N = integer 0-100 for the ENTIRE request, or ? if unknown. Keep progress across retries; explain any re-estimate. No repeats, private reasoning, secrets or extra calls. Use 100 only after completion and verification. Give a separate normal final reply.`;
}

function appendProgress(text, id) {
  return text + ' ' + progressInstruction(id);
}

function extractProgress(text) {
  if (!text?.includes(' [Hub SMART ')) return { text };
  const at = text.lastIndexOf(' [Hub SMART ');
  const id = /^ \[Hub SMART ([a-f0-9]{24})\]/.exec(text.slice(at))?.[1];
  if (!id || text.slice(at).trimEnd() !== ' ' + progressInstruction(id)) return { text };
  return { id, text: text.slice(0, at) };
}

module.exports = { progressInstruction, appendProgress, extractProgress };
