'use strict';

const maxCards = size => size === 'single' ? 1 : size === 'detailed' ? 32 : 12;
const sizes = ['auto', 'single', 'parallel', 'detailed'];
const schema = { type: 'array', minItems: 1, maxItems: 12, items: { type: 'string', minLength: 1, maxLength: 240 } };

function checklist(items) {
  if (!Array.isArray(items) || !items.length || items.length > schema.maxItems ||
    items.some(s => typeof s !== 'string' || !s.trim() || s.trim().length > schema.items.maxLength || /[\r\n]/.test(s.trim()))) {
    throw new Error('세부 검증 항목은 카드당 1~12개, 각 항목은 한 줄 240자 이내로 작성하세요.');
  }
  const clean = items.map(s => s.trim());
  if (new Set(clean).size !== clean.length) throw new Error('중복된 세부 검증 항목이 있습니다.');
  return clean;
}

const detailRule = [
  'Before assigning work, decompose the entire request into small, independently checkable actions. Cover each required behavior, relevant failure case, boundary and regression. Do not add unrelated scope or pad a simple fix.',
  'Group actions by ownership. Each card has one narrow deliverable, a named module or file boundary and a short implementation plan. Split broad cards into independently testable outcomes. Keep writes to the same files together. Use up to 32 cards as needed.',
  'Every card MUST include checks, an array of 1 to 12 distinct single-line strings (max 240 characters each, in the user language). Each is one concrete action plus its observable expected result. Aim for 4 to 8 checks for nontrivial work. Keep the detail concise and avoid duplicating the checklist.',
  'Start independent cards together with after: []. Add after only for an actual input required from a named prerequisite. Include ordinary tests under checks. Do not create separate coding sessions for individual assertions.',
].join('\n');

function instructions(task) {
  return task.checks?.length ? '[세부 작업과 완료 기준]\n' + task.checks.map((text, i) => (i + 1) + '. ' + text).join('\n')
    + '\n각 항목을 수행하고 확인한 근거와 확인하지 못한 부분을 구분해 보고하세요.' : '';
}

module.exports = { maxCards, sizes, schema, checklist, detailRule, instructions };
