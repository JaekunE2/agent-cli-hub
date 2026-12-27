function paintWorkspaceDetail(host, folders, editable) {
  const summary = folders.trustSummary;
  if (!summary) {
    const count = Number.isInteger(folders.referenceCount) ? '참조 폴더 ' + folders.referenceCount : '참조 폴더 수 확인 불가';
    host.innerHTML = `<p>기본 폴더 · ${esc(folderStateLabel(folders.trustState))}</p>
      <p>${count}</p><p class="muted">읽기 전용입니다. 경로 확인과 편집은 Hub를 실행한 PC에서 가능합니다.</p>`;
    return;
  }
  const trustBadge = (path, trust) => {
    if (!trust?.state) return '';
    if (trust.state === 'trusted') return '<span class="badge ok">신뢰됨</span>';
    if (trust.state === 'untrusted') {
      return `<span class="badge warn">미신뢰</span>${editable && path ? ` <button type="button" class="btn-sm" data-approve-folder="${esc(path)}">이 폴더 신뢰</button>` : ''}`;
    }
    return '<span class="badge warn">경로 확인 불가</span>';
  };
  const row = (path, trust) => `<li><span>${esc(path || '폴더 확인 불가')}</span>${trustBadge(path, trust)}</li>`;
  host.innerHTML = `<fieldset class="folder-fields">
    <h3>주 폴더</h3><ul>${row(folders.primaryCwd, summary.primary)}</ul>
    <h3>${'참조 폴더 ' + folders.referenceDirs.length}</h3>
    ${folders.referenceDirs.length ? `<ul>${folders.referenceDirs.map((path, i) => row(path, summary.refs[i])).join('')}</ul>` : '<p>참조 폴더 없음</p>'}
    ${folders.observedDirs?.length ? `<h3>감지된 폴더</h3><ul>${folders.observedDirs.map((path) => row(path)).join('')}</ul>` : ''}
    ${folders.managed && folders.applied?.revision !== folders.revision ? '<p>저장한 폴더 설정은 다음 실행부터 적용됩니다.</p>' : ''}
    ${editable ? '' : '<p>읽기 전용 세션입니다.</p>'}</fieldset>`;
}
