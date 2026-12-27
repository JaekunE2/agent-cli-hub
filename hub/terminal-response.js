'use strict';

// Presentation only. Startup guards and prompt delivery have different requirements.
function terminalResponse(screen, block) {
  const lines = screen.trimEnd().split('\n').slice(-20);
  const last = lines.at(-1).trim();
  const menuFooter = /(?:enter(?: to)? (?:confirm|select)|esc to (?:deny|reject|skip)|arrow keys to select|(?:Enter|엔터)(?:키)?(?:로|를 눌러|\s*[:·])\s*(?:확인|선택))/i;
  // Keep padding inside the optional marker group. Adjacent whitespace
  // quantifiers backtrack cubically on blank rows of a wide terminal.
  const choice = /^[^\S\n]*(?:[│┃][^\S\n]*)?[›❯>●][^\S\n]+(?:\d+[.)][^\S\n]+)?\S/m;
  const approvalOption = /^[^\S\n]*(?:[│┃][^\S\n]*)?(?:[›❯>][^\S\n]*)?(?:\d+[.)][^\S\n]+)?(?:Yes,? (?:proceed|allow|I trust)|Allow (?:once|always)|No,? (?:exit|deny|reject))\b/im;
  const tail = lines.join('\n');
  const yesNo = /\?\s*(?:\[y\/n\]|\(y\/n\))\s*$/i.test(last);
  const bottom = lines.slice(-3).join('\n');
  // A fresh composer below an old dialog means the question has already closed.
  if (/^\s*[›❯>]\s*$/m.test(bottom)) return '';
  if (choice.test(tail) && /navigate.*space\s+toggle.*enter\s+submit.*esc\s+skip/i.test(bottom)) return 'selection';
  const options = lines.filter(line => /^\s*(?:[│┃]\s*)?(?:[›❯>●]\s*)?\d+[.)]\s+\S/.test(line));
  const optionMenu = options.length >= 2 && last === options.at(-1).trim() && /[?？]\s*$/m.test(tail);
  const menu = choice.test(tail) && (menuFooter.test(last) || optionMenu ||
    /^esc to cancel(?:\s*$|\s*[·•])/i.test(last) && approvalOption.test(tail));
  const approval = ['permission', 'folder-trust'].includes(block) ||
    /(?:would you like to run the following command|do you want to (?:allow|run|proceed)|approve this command|trust this (?:folder|workspace)|^\s*allow\b.*\?|(?:허용|승인|신뢰)(?:하시겠습니까|할까요)\?)/im.test(tail);
  if ((approval || approvalOption.test(tail)) && (yesNo || menu || approvalOption.test(last) && choice.test(tail))) return 'approval';
  if (yesNo || menu || block === 'confirmation' && /press enter to continue/i.test(last)) return 'selection';
  return '';
}

module.exports = { terminalResponse };
