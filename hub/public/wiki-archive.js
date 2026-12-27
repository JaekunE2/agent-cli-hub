export function renderTrash(host, items, request) {
  host.innerHTML=items.map((p,i)=>`<div class="wiki-record">
    <div><strong>${esc(p.title)}</strong><div class="ums">${esc(new Date(p.deletedAt).toLocaleString(uiLocale()))}</div></div>
    <button class="btn-sm" data-restore="${i}">복원</button>
    <button class="danger ghost btn-sm" data-purge="${i}">${ICO.trash} 영구 삭제</button>
  </div>`).join('') || '<span class="ums">휴지통이 비어 있습니다.</span>';
  host.onclick=async e=>{
    const b=e.target.closest('[data-restore],[data-purge]');
    if(!b) return;
    const p=items[b.dataset.restore ?? b.dataset.purge];
    const purge=b.hasAttribute('data-purge');
    if(purge && !await confirmHubAction({title:'영구 삭제할까요?',target:p.title,
      detail:'문서와 모든 이전 버전이 삭제되며 복원할 수 없습니다.',action:'영구 삭제'})) return;
    request({action:purge?'purge':'restore', id:p.id, deletedAt:p.deletedAt});
  };
}

export async function historyMenu(host, url, page, edit) {
  host.textContent='불러오는 중…';
  try {
    const {versions}=await api(url+'&history='+encodeURIComponent(page.id),{requireOk:true,signal:AbortSignal.timeout(10000)});
    if(!host.isConnected) return;
    host.innerHTML=versions.map((v,i)=>`<div class="wiki-record">
      <div><strong>${esc(v.title)}</strong><div class="ums">${esc(new Date(v.updatedAt).toLocaleString(uiLocale()))}</div></div>
      <button class="btn-sm" data-version="${i}">편집기로 불러오기</button>
    </div>`).join('') || '<span class="ums">이전 버전이 없습니다.</span>';
    host.onclick=e=>{
      const b=e.target.closest('[data-version]');
      if(b)edit(versions[b.dataset.version]);
    };
  } catch(e) { host.textContent=e.message; }
}
