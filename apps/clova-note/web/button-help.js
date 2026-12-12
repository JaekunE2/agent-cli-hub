'use strict';

const helpNodes = new WeakMap();
let helpId = 0;
let buttonHelp;
let helpTarget;
let helpTimer;

function setButtonHelp(target, text) {
  let help = helpNodes.get(target);
  if (!help) {
    help = document.createElement('div');
    help.id = 'buttonHelp-' + ++helpId;
    help.className = 'button-help';
    help.setAttribute('role', 'tooltip');
    help.hidden = true;
    document.body.append(help);
    const describedBy = target.getAttribute('aria-describedby');
    target.setAttribute('aria-describedby', [describedBy, help.id].filter(Boolean).join(' '));
    helpNodes.set(target, help);
  }
  target.dataset.tip = text;
  help.textContent = text;
}

for (const target of document.querySelectorAll('[data-tip]')) setButtonHelp(target, target.dataset.tip);

function hideButtonHelp() {
  clearTimeout(helpTimer);
  if (buttonHelp) buttonHelp.hidden = true;
  buttonHelp = null;
  helpTarget = null;
}

function showButtonHelp(target) {
  hideButtonHelp();
  if (!helpNodes.has(target)) setButtonHelp(target, target.dataset.tip);
  buttonHelp = helpNodes.get(target);
  helpTarget = target;
  (target.closest('dialog[open]') || document.body).append(buttonHelp);
  buttonHelp.hidden = false;
  const anchor = target.getBoundingClientRect();
  const size = buttonHelp.getBoundingClientRect();
  buttonHelp.style.left = Math.max(8, Math.min(anchor.left, innerWidth - size.width - 8)) + 'px';
  const y = anchor.bottom + 6 + size.height <= innerHeight - 8
    ? anchor.bottom + 6 : Math.max(8, anchor.top - size.height - 6);
  buttonHelp.style.top = y + 'px';
}

document.addEventListener('pointerover', event => {
  if (event.pointerType === 'touch') return;
  if (event.target === buttonHelp) return clearTimeout(helpTimer);
  const target = event.target.closest('[data-tip]');
  if (target && target !== helpTarget) showButtonHelp(target);
  else if (target) clearTimeout(helpTimer);
});
document.addEventListener('pointerout', event => {
  if (!helpTarget || (!helpTarget.contains(event.target) && event.target !== buttonHelp)) return;
  if (helpTarget.contains(event.relatedTarget) || event.relatedTarget === buttonHelp || helpTarget.matches(':focus-visible')) return;
  helpTimer = setTimeout(hideButtonHelp, 120);
});
document.addEventListener('focusin', event => {
  const target = event.target.closest('[data-tip]');
  if (target?.matches(':focus-visible')) showButtonHelp(target);
});
document.addEventListener('focusout', event => {
  if (event.target === helpTarget) hideButtonHelp();
});
document.addEventListener('pointerdown', hideButtonHelp);
document.addEventListener('scroll', hideButtonHelp, true);
window.addEventListener('resize', hideButtonHelp);

document.addEventListener('click', event => {
  for (const menu of document.querySelectorAll('.action-menu[open]')) {
    const command = event.target.closest('.action-menu-items button');
    if (menu.contains(event.target) && !command) continue;
    const focused = menu.contains(document.activeElement);
    menu.open = false;
    if (focused) menu.querySelector('summary').focus();
  }
});
document.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || event.defaultPrevented) return;
  const menu = document.activeElement?.closest('.action-menu[open]');
  if (menu) {
    menu.open = false;
    menu.querySelector('summary').focus();
  }
  hideButtonHelp();
});
