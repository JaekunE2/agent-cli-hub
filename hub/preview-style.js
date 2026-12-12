'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { digest, asset } = require('./preview-site');

const {pick}=require('./preview-targets');

function styleRule(selector, key, value) {
  if (!selector) throw Error('화면에서 요소를 먼저 선택하세요.');
  const color = ['color', 'background-color'].includes(key);
  const length = ['padding', 'margin', 'font-size', 'border-radius', 'gap'].includes(key);
  if (typeof value !== 'string' || !(color && /^#[a-f0-9]{6}$/i.test(value) || length && /^\d{1,3}$/.test(value))) throw Error('색상 또는 0~999px 값을 확인하세요.');
  return selector + ' { ' + key + ': ' + value + (length ? 'px' : '') + ' !important; }';
}

async function verifyTargets(page, rules) {
  const selectors = [...new Set(rules.map(rule => rule.split(' {')[0]))];
  if (!await page.evaluate(paths => paths.every(s => document.querySelectorAll(s).length === 1), selectors))
    throw Error('화면이 바뀌었습니다. 처음부터 다시 선택하세요.');
}

async function previewStyles({ page, selected, rules }, key, value) {
  if (!selected.size) throw Error('화면에서 요소를 먼저 선택하세요.');
  const paths = [...selected];
  const batch = paths.map(s => styleRule(s, key, value));
  await verifyTargets(page, batch);
  await page.addStyleTag({ content: batch.join('\n') });
  paths.forEach((s, i) => rules.set(s + key, batch[i]));
}

async function saveStyles(site,rules,page,run,sheet) {
  if (!rules.length) throw Error('적용할 스타일이 없습니다.');
  await verifyTargets(page,rules);
  if(site.dynamic && !sheet)throw Error('저장할 CSS 파일을 선택하세요.');
  const target=sheet ? run.targets?.get(sheet) : site;
  if(!target)throw Error('저장할 CSS 파일을 선택하세요.');
  const {file}=await asset(site.root,sheet || site.entry);
  const {version}=target;
  const source=await fs.readFile(file,'utf8');
  if(file!==target.file || digest(source)!==version || !sheet && !/<\/head\s*>/i.test(source))
    throw Error('파일이 바뀌었거나 head가 없습니다. 다시 열어 확인하세요.');
  if(sheet && (await run.stylesheets.matching()).get(sheet)?.version!==version)
    throw Error('파일이 바뀌었습니다.');
  const nl=source.includes('\r\n')?'\r\n':'\n';
  const css=nl+rules.join(nl)+nl;
  const next=sheet?source+css:source.replace(/<\/head\s*>/i,'<style>'+css+'</style>'+nl+'$&');
  const tmp=path.join(path.dirname(file),'.preview-'+randomUUID());
  await fs.writeFile(tmp,next,{flag:'wx',mode:(await fs.stat(file)).mode});
  try {
    if(path.relative(file,await fs.realpath(file)) || digest(await fs.readFile(file))!==version)
      throw Error('파일이 바뀌었습니다.');
    await fs.rename(tmp,file);
    target.version=digest(next);
    if(sheet)run.stylesheets.updated(target.href,target.version);
  } catch (error) { await fs.unlink(tmp).catch(()=>{}); throw error; }
}
module.exports = { pick, styleRule, previewStyles, saveStyles };
