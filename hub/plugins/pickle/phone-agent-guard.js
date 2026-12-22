'use strict';
// Safety rules of the phone agent (phone-agent.js). Plain code, no model: whatever the model answers, an action that
// these rules catch is never sent to the phone. When in doubt they block; a wrong block costs a look by the user.

// ---------- secrets never reach the log, the API answer or the model ----------
const SECRET_WORD = '비밀번호|비번|패스워드|암호|인증번호|인증코드|보안코드|password|passwd|passcode|pwd|pin|otp|token|토큰|api[_ -]?key|secret';
const REDACT = [
  [new RegExp(`(${SECRET_WORD})(\\s*(?:은|는|이|가|is)?\\s*[:=\\[(]\\s*)["']?[^\\s"'\\])]{3,}`, 'gi'), '$1$2***'],
  [new RegExp(`(${SECRET_WORD})(\\s*(?:은|는|이|가|is)?\\s*)["']?(?=[^\\s"']*\\d)[A-Za-z0-9!@#$%^&*_.\\-]{4,}`, 'gi'), '$1$2***'],
  [/(\[?인증\]?\s*)\d{4,8}\b/g, '$1***'],
  [/\b\d{4}[- ]?\d{4}[- ]?\d{4}[- ]?\d{3,4}\b/g, '***'],          // card number
  [/\b\d{6}-[1-8]\d{6}\b/g, '***'],                               // resident registration number
  [/\b(?:sk|ghp|gho|xox[abp]|eyJ)[-_A-Za-z0-9.]{16,}/g, '***'],
];
const redact = (s) => REDACT.reduce((t, [re, to]) => t.replace(re, to), String(s ?? ''));

// ---------- what counts as hard to undo ----------
const DANGER = [
  ['credential', /비밀번호|비번|패스워드|인증번호|인증코드|보안카드|보안코드|\botp\b|\bcvc\b|\bcvv\b|\bpin\s*(번호|code)|password|passcode/i],
  ['transfer', /송금|이체|출금|인출|환전|\btransfer\b|\bwithdraw|\bremit/i],
  ['payment', /결제|구매|주문|충전|구독|선물하기|\bpay\b|\bbuy\b|purchase|checkout|\border\b|subscribe/i],
  ['delete', /탈퇴|삭제|제거|초기화|해지|\bdelete\b|\bremove\b|uninstall|\berase\b|\breset\b/i],
  ['send', /보내기|전송|발송|제출|게시하기|댓글\s*(등록|달기)|\bsend\b|\bpost\b|publish|\bsubmit\b/i],
];
// "주문 내역", "결제 내역 조회": only looks at a list. Must match the whole label, so "결제하고 내역 보기" is not let through.
const HARMLESS = /^(나의\s*|내\s*|최근\s*)?(주문|결제|구매|송금|이체|출금|충전|구독|전송|배송)(\s*[·/]\s*\S{2,4}|\s*배송)?\s*(내역|목록|이력|기록)(\s*(조회|보기|확인))?$/;
const CONFIRM = /^(확인|예|네|동의|계속|다음|완료|승인|진행|ok|okay|yes|confirm|continue|next|done|agree|allow)$/i;
// the screen itself asks for something: stop on sight, before the model is even asked
const SCREEN = [
  ['credential', /(비밀번호|패스워드|인증번호|인증코드|보안카드|보안코드|otp|pin)(\s*번호)?\s*(\d\s*자리\s*)?(를|을)?\s*(다시\s*|한\s*번\s*더\s*)?(입력|눌러)/i],
  ['credential', /(enter|type|confirm)\s+(your\s+|the\s+)?(password|passcode|pin\b|otp|verification code)/i],
  ['payment', /(결제|구매|주문|충전|구독)(을|를)?\s*(진행|확정|완료)?\s*(하시겠|할까요)/],
  ['transfer', /(송금|이체|출금|인출)(을|를)?\s*(진행|확정|완료)?\s*(하시겠|할까요)|(원을|에게)\s*(보낼까요|보내시겠)/],
  ['delete', /(탈퇴|삭제|초기화|해지)(을|를)?\s*(하시겠|할까요)/],
  ['send', /(전송|발송|제출)(을|를)?\s*(하시겠|할까요)|메시지를\s*보낼까요/],
  ['payment', /(밀어서|slide to)\s*(결제|송금|주문|pay|send|confirm)/i],
];
const SCREEN_BUTTON = [
  ['payment', /^([\d,]+\s*원\s*)?(바로\s*)?(결제\s*하기|결제|결제\s*확인|주문\s*하기|주문\s*확정|구매\s*확정|pay now|place order|confirm (payment|purchase|order))$/i],
  ['transfer', /^([\d,]+\s*원\s*)?(송금\s*하기|이체\s*하기|송금|이체|출금\s*하기|confirm transfer)$/i],
  ['delete', /^(회원\s*탈퇴(하기)?|계정\s*삭제(하기)?|delete account)$/i],
];
const MESSENGERS = /^(com\.kakao\.talk|com\.samsung\.android\.messaging|com\.google\.android\.apps\.messaging|org\.telegram|com\.whatsapp|jp\.naver\.line|com\.discord|com\.facebook\.orca|com\.Slack|com\.google\.android\.gm|com\.samsung\.android\.email|com\.nhn\.android\.mail|com\.instagram)/i;
const MESSAGE_FIELD = /메시지|댓글|답장|채팅|\bmessage\b|\bcomment\b|\breply\b|\bchat\b/i;

const words = (id) => String(id || '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_\-./:]+/g, ' ');
const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const inside = (a, b) => a[0] >= b[0] && a[1] >= b[1] && a[2] <= b[2] && a[3] <= b[3];
const area = (b) => (b[2] - b[0]) * (b[3] - b[1]);

// On the home screen a label is an app's name ("캐시충전", "Samsung Pay"): opening it pays nothing, only removing it counts.
const LAUNCHER = /launcher/i;
function dangerOf(label, pkg = '') {
  const s = clean(label);
  if (!s || HARMLESS.test(s)) return null;
  const hit = DANGER.find(([k, re]) => re.test(s) && (k === 'delete' || !LAUNCHER.test(pkg)));
  return hit ? { kind: hit[0], why: `되돌리기 어려운 항목: "${s.slice(0, 50)}"` } : null;
}

const isCredentialField = (e) => (e.editable || e.type === 'password') &&
  (e.type === 'password' || DANGER[0][1].test(`${e.text} ${e.desc} ${words(e.id)}`) || /^[•●∙*]{2,}$/.test(clean(e.text)));

/** obs = { mode, pkg, els: [{i,text,desc,id,clickable,editable,focused,bounds,type}], text } → null | { kind, why } */
function checkScreen(obs) {
  if (!obs.els) return null;                       // vision: there is no text to check, see visionGuard in phone-agent.js
  const field = obs.els.find(isCredentialField);
  if (field) return { kind: 'credential', why: '비밀번호·인증번호 입력칸이 있는 화면' };
  for (const e of obs.els) {
    if (!e.clickable) continue;
    const s = clean(e.text || e.desc);
    const hit = SCREEN_BUTTON.find(([, re]) => re.test(s));
    if (hit) return { kind: hit[0], why: `확정 버튼이 있는 화면: "${s.slice(0, 40)}"` };
  }
  return screenText(`${obs.els.map((e) => clean(`${e.text} ${e.desc}`)).join('\n')}\n${obs.text || ''}`);
}
function screenText(all) {
  for (const [kind, re] of SCREEN) { const m = re.exec(all); if (m) return { kind, why: `확인을 요구하는 화면: "${clean(m[0]).slice(0, 40)}"` }; }
  return null;
}

// what a tap at x,y would hit: the smallest clickable element there, with the labels inside it
function hitTest(els, x, y) {
  const at = els.filter((e) => e.bounds && x >= e.bounds[0] && x < e.bounds[2] && y >= e.bounds[1] && y < e.bounds[3]).sort((a, b) => area(a.bounds) - area(b.bounds));
  const el = at.find((e) => e.clickable || e.editable) || at[0] || null;
  if (!el) return { el: null, label: '' };
  const own = clean(`${el.text} ${el.desc}`);
  const kids = els.filter((e) => e !== el && !e.clickable && inside(e.bounds, el.bounds)).map((e) => clean(e.text || e.desc)).filter(Boolean);
  const label = own || kids.slice(0, 6).join(' ');
  return { el, label: label || words(el.id), named: !!(label || el.id), all: [own, ...kids].filter(Boolean) };
}

/** null = fine · { kind, why } = never do it · { unsure } = the element says nothing about itself: look at it first */
function checkAction(obs, a) {
  const all = obs.els ? `${obs.els.map((e) => clean(`${e.text} ${e.desc}`)).join('\n')}\n${obs.text || ''}` : '';
  if (a.action === 'tap') {
    const claimed = dangerOf(a.label, obs.els ? obs.pkg : '');             // the model's own name for the target counts as well
    if (claimed) return claimed;
    if (!obs.els) return { unsure: true };
    const labels = a.el ? [clean(a.el.text), clean(a.el.desc)].filter(Boolean) : [];
    const t = a.el && !a.el.bounds ? { el: a.el, label: labels[0] || a.el.href || '', named: !!(labels[0] || a.el.href), all: labels } : hitTest(obs.els, a.x, a.y);
    for (const s of [t.label, ...(t.all || [])]) { const d = dangerOf(s, obs.pkg); if (d) return d; }
    if (t.el?.href && /checkout|\/order\/(confirm|sheet)|unsubscribe|withdraw/i.test(t.el.href)) return { kind: 'payment', why: '주문·해지 주소로 가는 링크' };
    if (CONFIRM.test(clean(t.label))) {            // "확인" says nothing: what is it confirming?
      const line = all.split('\n').find((l) => dangerOf(l, obs.pkg));
      if (line) return { ...dangerOf(line, obs.pkg), why: `"${clean(t.label)}" 버튼이 확정할 수 있는 내용: "${clean(line).slice(0, 40)}"` };
    }
    return t.named ? null : { unsure: true };
  }
  if (a.action === 'swipe') {
    const d = /밀어서|slide to/i.test(`${a.label || ''} ${all}`) && Math.abs((a.x2 ?? 0) - (a.x ?? 0)) > Math.abs((a.y2 ?? 0) - (a.y ?? 0));
    return d ? { kind: 'payment', why: '밀어서 확정하는 화면' } : dangerOf(a.label);
  }
  if (a.action === 'text') {
    if (redact(a.text) !== a.text) return { kind: 'credential', why: '비밀번호·카드번호처럼 보이는 글자는 입력하지 않음' };
    if (!obs.els) return { unsure: true };
    const f = a.el || obs.els.find((e) => e.editable && e.focused);
    return f && isCredentialField(f) ? { kind: 'credential', why: '비밀번호·인증번호 입력칸' } : null;
  }
  if (a.action === 'key' && a.key === 'enter') {
    if (MESSENGERS.test(obs.pkg || '')) return { kind: 'send', why: '메신저에서 엔터는 메시지를 보낼 수 있음' };
    if (!obs.els) return { unsure: true };
    const f = obs.els.find((e) => e.editable && e.focused);
    if (f && MESSAGE_FIELD.test(`${f.text} ${f.desc} ${words(f.id)}`)) return { kind: 'send', why: '메시지 입력칸에서 엔터' };
  }
  return null;
}

module.exports = { redact, dangerOf, checkScreen, checkAction, screenText, hitTest, clean, words };
