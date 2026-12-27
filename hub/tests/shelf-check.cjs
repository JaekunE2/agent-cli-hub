const assert=require('node:assert/strict');
async function categories(frame){
  await frame.locator('.categories').waitFor();
  const categories=frame.locator('.categories button');
  assert.equal(await categories.count(),12);
  const unique=new Set();
  for(let i=0;i<12;i++){
    const count=Number(await categories.nth(i).locator('span').innerText());
    await categories.nth(i).click();
    const keys=await frame.locator('button.open').evaluateAll(list=>list.map(b=>b.dataset.tool));
    assert.equal(keys.length,count);
    for(const key of keys)unique.add(key);
    await frame.getByText('분류',{exact:true}).click();
  }
  assert.equal(unique.size,845);
  await frame.getByText('전체',{exact:true}).click();
  assert.equal(await frame.locator('button.open').count(),845);
}
module.exports=async(p,frame)=>{
  await frame.locator('.open').first().waitFor();
  assert.equal(await frame.locator('[data-tool="pdf/merge-pdf"]').count(),0);
  const q=frame.getByLabel('도구 검색');
  await q.fill('사진 자르기');
  await frame.locator('[data-tool="image/image-cropper"]').waitFor();
  await q.fill('image/image-resizer');
  await frame.getByRole('button',{name:'이미지 크기 조절 즐겨찾기 추가'}).click();
  await frame.locator('[data-tool="image/image-resizer"]').click();
  await frame.locator('body').filter({hasText:'example.png'}).waitFor();
  await p.getByRole('button',{name:'이미지 크기 조절 즐겨찾기 해제'}).click();
  await p.getByText('전체 도구',{exact:true}).click();
  await frame.locator('main .open').first().waitFor();
  assert.equal(await q.inputValue(),'image/image-resizer');
  await frame.locator('#favorites').click();
  assert.equal(await frame.locator('.open').count(),0);
  await frame.locator('[data-view=recent]').click();
  assert.equal(await frame.locator('[data-tool="image/image-resizer"]').count(),1);
  await frame.locator('#clear').click();
  assert.equal(await frame.locator('.open').count(),0);
};
module.exports.categories=categories;
