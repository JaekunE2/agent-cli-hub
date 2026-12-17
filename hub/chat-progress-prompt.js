'use strict';

// Preserve the exact one-turn format for stateless providers and old transcripts.
function legacyInstruction(id, mode) {
  const tag = `[Hub SMART ${id}]`;
  if (mode === 'tag') return tag;
  if (mode === 'agy-tag') return `${tag} For THIS request only: at milestones copy [[HUB_PROGRESS|${id}|N|status]] exactly, replacing only N and status. Give a separate normal final reply.`;
  if (mode === 'setup') return `${tag} For this and later requests ONLY when tagged, use the current Hub SMART tag's 24 hex digits as ID. At milestones (~10% or stage change) emit a standalone line [[HUB_PROGRESS|ID|N|brief status in user's language]]. N=integer 0-100 for the whole request or ?. Keep progress across retries. No repeats, private reasoning, secrets or extra calls. 100 only after verified completion. Give a separate normal final reply.`;
  return `[Hub SMART ${id}] For THIS request only: at meaningful changes (~10% or new stage, not per tool), emit a standalone line [[HUB_PROGRESS|${id}|N|brief status in user's language]]. N = integer 0-100 for the ENTIRE request, or ? if unknown. Keep progress across retries; explain any re-estimate. No repeats, private reasoning, secrets or extra calls. Use 100 only after completion and verification. Give a separate normal final reply.`;
}

function v2Instruction(id, mode) {
  const base=legacyInstruction(id,mode);
  if(mode==='tag'||mode==='agy-tag')return base;
  return base.replace('Give a separate', 'Start each status with one actual phase: [Analysis], [Design], [Build], [Test], [Summary], [Follow-up] or [Task], then a space and the report. Give a separate');
}

function progressInstruction(id, mode) {
  if (mode === 'tag') return legacyInstruction(id, mode);
  if (mode === 'agy-tag') {
    return `[Hub SMART ${id}] For THIS request only: copy [[HUB_PROGRESS|${id}|N|status]] only alongside a tool call (never alone without a tool call), or with 100 and your final reply.`;
  }
  return v2Instruction(id, mode).replace(
    'Give a separate',
    'Emit intermediate progress only alongside a tool call, never alone. Give a separate',
  );
}

function appendProgress(text, id, mode) {
  return text + ' ' + progressInstruction(id, mode);
}

function extractProgress(text) {
  if (!text?.includes(' [Hub SMART ')) return { text };
  const at = text.lastIndexOf(' [Hub SMART ');
  const tail = text.slice(at + 1).trimEnd();
  const id = /^\[Hub SMART ([a-f0-9]{24})\]/.exec(tail)?.[1];
  if (!id || !['tag','setup','single','agy-tag'].some(mode =>
    tail === progressInstruction(id, mode) || tail === v2Instruction(id, mode) || tail === legacyInstruction(id, mode)
  )) return { text };
  return { id, text: text.slice(0, at) };
}

module.exports = { progressInstruction, appendProgress, extractProgress };
