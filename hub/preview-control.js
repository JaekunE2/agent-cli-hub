'use strict';
const { pick, previewStyles, saveStyles } = require('./preview-style');
const { frame, check, sizes } = require('./preview-check');

async function control(run, input) {
  const { page, site, rules, actions } = run;
  const { op, x, y, key, value } = input;
  const selected = run.selected ??= new Set();
  if (op === 'recipe' && !site.dynamic && !run.readOnly) {
    if(!actions.length)throw Error('화면에서 동작을 먼저 기록하세요.');
    require('./preview-scenario').validate({expected:value,actions});
    return {actions,entry:site.entry,expected:value.trim()};
  }
  if (op === 'check') {
    const replay=input.replay===undefined ? actions :
      require('./preview-scenario').validate({expected:value,actions:input.replay});
    const results=await check(run,value,replay);
    run.recipe={expected:value,actions:replay};
    return {results,
      steps:replay.map(({type,selector})=>({type,selector}))};
  }
  if (op === 'size' && Object.hasOwn(sizes, value)) await page.setViewportSize(sizes[value]);
  else if (op === 'reset') {
    selected.clear();
    run.targets=null;
    run.resetRequests();
    actions.length = run.incidents.length = 0;
    rules.clear();
    await page.goto(site.url);
  } else if (op === 'clearSelection') selected.clear();
  else if (op === 'unpick') {
    if (!selected.delete(input.selector)) throw Error('선택한 요소를 확인하세요.');
  } else if (op==='parent') {
    if(!selected.has(input.selector) || page.url()!==site.url)throw Error('화면에서 요소를 먼저 선택하세요.');
    const parent=await pick(page,{parentOf:input.selector});
    selected.delete(input.selector);
    selected.add(parent);
  } else if (op === 'click' || op === 'pick') {
    const { width, height } = page.viewportSize();
    if (![x,y].every(Number.isInteger) || x < 0 || y < 0 || x >= width || y >= height) throw Error('화면 좌표를 확인하세요.');
    const selector = await pick(page, { x, y });
    if (op === 'pick') {
      if (page.url() !== site.url) throw Error('시작 파일에서만 적용할 수 있습니다.');
      if (!selected.delete(selector)) {
        if(!run.targets || !rules.size && !selected.size)run.targets=await run.stylesheets?.matching();
        selected.add(selector);
      }
    } else {
      if (actions.length >= 30) throw Error('동작은 최대 30개까지 기록됩니다.');
      const stable=await page.locator(selector).evaluate(node=>{
        for(const key of ['data-testid','id','name']){
          const value=node.getAttribute(key);
          if(!/^[a-zA-Z_][\w.-]{0,79}$/.test(value || '')) continue;
          const css='['+key+'="'+value+'"]';
          if(document.querySelectorAll(css).length===1)return css;
        }
      });
      await page.locator(selector).click({position:await page.locator(selector).evaluate((node,{x,y})=>{
        const r=node.getBoundingClientRect();
        return {x:x-r.left-node.clientLeft,y:y-r.top-node.clientTop};
      },{x,y})});
      actions.push({ type: 'click', selector:stable || selector });
    }
  } else if (op === 'fill') {
    if (typeof value !== 'string' || value.length > 500 || actions.length >= 30) throw Error('입력 크기나 동작 개수를 확인하세요.');
    const selector = actions.at(-1)?.selector;
    if (!selector) throw Error('입력칸을 먼저 클릭하세요.');
    const target = page.locator(selector);
    if (await target.evaluate(node => node.type === 'password' || node.autocomplete==='one-time-code')) throw Error('비밀번호와 일회용 코드는 기록할 수 없습니다.');
    await target.fill(value);
    actions.push({ type: 'fill', selector, text: value });
  } else if (op === 'style') {
    if (page.url() !== site.url) throw Error('시작 파일에서만 적용할 수 있습니다.');
    await previewStyles(run, key, value);
  } else if (op === 'apply') {
    if (run.readOnly || page.url() !== site.url) throw Error('시작 파일에서만 적용할 수 있습니다.');
    await saveStyles(site, [...rules.values()], page,run,input.sheet);
    rules.clear();
  } else if (op !== 'frame') throw Error('지원하지 않는 화면 동작입니다.');
  const selectors = [...selected];
  run.selector = selectors.at(-1) || '';
  const elements=await require('./preview-targets').details(page,selectors);
  return { ...await frame(run), selectors,elements, dynamic:!!site.dynamic,
    sheets:[...(run.targets?.keys() || [])],pending:rules.size,changes:[...rules.values()] };
}
module.exports = { control };
