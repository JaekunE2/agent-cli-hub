const workspaceRegistry = '/api/trusted-folders';
let workspacePanel;

async function workspaceRequest(path, options) {
  const result = await api(path, options);
  if (!result.error) return result;
  const labels = {
    INVALID_FOLDER: '서버의 기존 로컬 폴더 경로를 입력하세요.',
    REVISION_CONFLICT: '다른 곳에서 설정을 변경했습니다. 새로고침 후 다시 시도하세요.',
    FOLDER_EXISTS: '이미 등록된 신뢰 폴더입니다.',
    FOLDER_CHANGED: '폴더가 변경됐습니다. 해제 후 다시 등록하세요.',
    LOCAL_REQUIRED: '이 PC에서 허브를 열어 폴더를 관리하세요.',
    SESSION_READ_ONLY: '읽기 전용 세션입니다.',
    SESSION_NOT_FOUND: '이 세션을 찾을 수 없습니다.',
    SESSION_AMBIGUOUS: '연결된 세션이 여러 개라 편집할 수 없습니다.',
  };
  throw Object.assign(new Error(labels[result.code] || result.error), {code:result.code});
}

const canEditGroupFolders = () => state.features?.sessionGroupFolders && localFolderUI() && !window.HUB_RELAY_NATIVE;
const groupFoldersEndpoint = id => `/api/session-groups/${encodeURIComponent(id)}/folders`;
let groupFolderRequest;

async function openGroupSessionDrawer(groupId, onCreated) {
  let preferred;
  groupFolderRequest?.abort();
  if (canEditGroupFolders()) {
    const request = groupFolderRequest = new AbortController();
    try {
      const result = await workspaceRequest(groupFoldersEndpoint(groupId) + '?default=1',
        {signal:request.signal, requireOk:true});
      if (request.signal.aborted || !canEditGroupFolders()) return;
      preferred = result.primaryCwd;
    } catch (error) {
      if (!request.signal.aborted) toast(error.message, 5000, 'danger');
      return;
    }
  }
  const sg = getSessionGroupsData();
  const group = sg.groups.find(g => g.id === groupId);
  if (!group) return toast('그룹을 찾을 수 없습니다');
  const belongs = kind => item => item.cwd && groupOfSessionKeys(sessionKeysForEntry({kind,item}), sg)?.id === groupId;
  const cwd = preferred || state.terms.find(belongs('term'))?.cwd || state.recent.find(belongs('recent'))?.cwd || currentViewCwd();
  return openNewTermDrawer(cwd, onCreated, null, group.name, null, groupId);
}

function openGroupFolders(id, parent) {
  if (!canEditGroupFolders()) return;
  const group = getSessionGroupsData().groups.find(g => g.id === id);
  if (!group) return toast('그룹을 찾을 수 없습니다');
  closeWorkspacePanel();
  const endpoint = groupFoldersEndpoint(id);
  const request = new AbortController(), signal = request.signal;
  const drawer = workspacePanel = openDrawer({
    title:'그룹 폴더', parent, width:500, focus:true,
    bodyHTML:`<form data-group-folders class="drw-sec">
      <b style="overflow-wrap:anywhere">${esc(group.name)}</b>
      <span class="muted" data-group-folder-summary></span>
      <fieldset class="folder-fields" disabled>
        <label for="groupFolderMain">그룹 기본 폴더</label>
        <div class="fp-input-row">
          <input id="groupFolderMain" data-group-folder-main placeholder="작업 폴더 경로" autocomplete="off">
          <button type="button" data-group-folder-pick>폴더 선택</button>
        </div>
        <p class="muted">이 그룹에서 새 세션을 열 때 사용할 폴더입니다.</p>
        <label class="row"><input type="checkbox" data-group-folder-apply> 하위 세션 주 폴더에도 적용</label>
        <p class="muted">참조 폴더는 유지합니다. 실행 중인 세션은 다음 시작부터 적용됩니다.</p>
        <div class="dlg-foot">
          <button type="button" class="ghost" data-group-folder-clear>기본 폴더 해제</button>
          <button type="submit" class="primary" data-group-folder-save>저장</button>
        </div>
      </fieldset>
      <span role="status" data-group-folder-status></span>
      <span role="alert" class="pj-error" data-group-folder-error></span>
      <button type="button" data-group-folder-reload hidden>다시 불러오기</button>
    </form>`,
    onClose() { request.abort(); workspacePanel = null; }
  });
  const form = $('[data-group-folders]', drawer), fields = $('fieldset', form);
  const control = key => $(`[data-group-folder-${key}]`, form);
  const input = control('main'), apply = control('apply'), save = control('save'), clear = control('clear');
  const status = control('status'), error = control('error'), reload = control('reload');
  let current;
  function sync() {
    const path = input.value.trim();
    apply.disabled = !path || !current.editable;
    if (apply.disabled) apply.checked = false;
    clear.disabled = !current.primaryCwd || !path;
    save.disabled = path === (current.primaryCwd || '') && !apply.checked;
    status.textContent = !path && current.primaryCwd ? '그룹 기본 폴더만 해제합니다. 하위 세션의 폴더는 유지합니다.' : '';
    error.textContent = '';
  }
  async function load(result = '') {
    fields.disabled = reload.hidden = true;
    error.textContent = '';
    status.textContent = result || '폴더 정보를 불러오는 중…';
    try {
      current = await workspaceRequest(endpoint, {signal, requireOk:true});
      if (signal.aborted) return;
      const {total, editable, running, skipped} = current;
      control('summary').textContent = total
        ? ['전체 ' + total, '적용 대상 ' + editable, '실행 중 ' + running, '제외 ' + skipped].join(' · ')
        : '이 그룹에는 아직 세션이 없습니다.';
      input.value = current.primaryCwd || '';
      apply.checked = fields.disabled = false;
      sync();
      status.textContent = result;
    } catch (err) {
      status.textContent = result;
      error.textContent = err.message;
      reload.hidden = false;
    }
  }
  form.oninput = sync;
  reload.onclick = () => load();
  clear.onclick = () => { input.value = ''; sync(); input.focus(); };
  control('pick').onclick = async () => {
    try {
      await pickWorkspaceFolder(input.value.trim(), path => {
        if (signal.aborted || !path) return;
        input.value = path;
        sync();
      });
    } catch (err) { error.textContent = err.message; }
  };
  form.onsubmit = async event => {
    event.preventDefault();
    if (fields.disabled || save.disabled || !canEditGroupFolders()) return;
    const primaryCwd = input.value.trim() || null;
    const body = {revision:current.revision, primaryCwd, applyToSessions:!!primaryCwd && apply.checked};
    fields.disabled = true;
    error.textContent = '';
    status.textContent = '저장 중…';
    try {
      const saved = await workspaceRequest(endpoint, {method:'PUT', body, requireOk:true});
      if (saved.changed) void workspaceChanged();
      if (signal.aborted) return;
      const counts = ['변경 ' + saved.changed, '다음 실행 ' + saved.pending, '제외 ' + saved.skipped].join(' · ');
      await load(primaryCwd ? '그룹 폴더를 저장했습니다. ' + counts : '그룹 기본 폴더를 해제했습니다.');
    } catch (err) {
      status.textContent = '';
      error.textContent = err.message;
      if (err.status === 409 || err.code === 'REVISION_CONFLICT') {
        reload.hidden = false;
        reload.focus();
      } else fields.disabled = false;
    }
  };
  void load();
}

// Git and Floorplan read the same session binding. Pending launch changes cannot
// silently retarget a live terminal, and relay clients only receive server aliases.
async function sessionWorkspace(item,term=false,key='') {
  if (!localFolderUI() || window.HUB_RELAY_NATIVE || item?.remoteRun) return {refs:[]};
  const project = term ? projectOfTerm(item) : projectOfSession(item?.sessionId);
  const context = item?.folderContext;
  const native = ['claude','codex','agy','cursor'].includes(item?.agent);
  key ||= context?.sessionKey || (term || native ? folderTarget(item,term)?.key : '');
  let saved;
  if (key) {
    try { saved = await workspaceRequest(folderEndpoint(key)); } catch {}
  }
  const refs = Array.isArray(saved?.referenceDirs) ? saved.referenceDirs.filter(Boolean) : [];
  const primary = saved ? (saved.managed && saved.trustSummary?.primary?.state==='trusted' && saved.primaryCwd)
    : context?.trustState==='trusted' && context.primaryCwd;
  const applied = term && item?.exited===null && context?.hasPendingChanges;
  return {primary:item?.projectRoot || project?.cwd || item?.primaryCwd ||
    (applied ? saved?.applied?.primaryCwd || item.cwd : primary) || '', refs};
}

function workspaceChanged() {
  return Promise.all([refreshOverview(), refreshRecent()]);
}

// Ask only when AGY reports several roots and the CLI did not identify a primary.
async function ensureAgyWorkspace(session) {
  const dirs = session?.observedDirs;
  if (!localFolderUI() || session?.agent !== 'agy' || session.ideOnly || session.cwd || !Array.isArray(dirs) || dirs.length < 2) return;
  const endpoint = folderEndpoint(folderTarget(session).key);
  const saved = await workspaceRequest(endpoint);
  if (saved.primaryCwd || !saved.editable) return saved.primaryCwd;
  const primaryCwd = await new Promise(resolve => {
    const drawer = openDrawer({
      title: '이전 대화의 작업 폴더 선택', width: 520, focus: true,
      bodyHTML: '<p>Antigravity에 여러 폴더가 기록되어 있습니다. 이 대화에 사용할 기본 폴더를 선택하면 다음에도 같은 위치에서 엽니다.</p>' +
        dirs.map((path,i)=>'<button type="button" data-agy-root="'+i+'" style="white-space:normal;overflow-wrap:anywhere;text-align:left">'+esc(path)+'</button>').join(''),
      footerHTML: '<button data-drw-close>취소</button>', onClose: () => resolve(null)
    });
    drawer.querySelectorAll('[data-agy-root]').forEach(b => b.onclick = () => {
      resolve(dirs[Number(b.dataset.agyRoot)]);
      drawer.close();
    });
  });
  if (!primaryCwd) throw new Error('작업 폴더 선택을 취소했습니다.');
  await workspaceRequest(endpoint, {method:'PUT',body:{revision:saved.revision,primaryCwd,referenceDirs:saved.referenceDirs}});
  await workspaceChanged();
  return primaryCwd;
}

function closeWorkspacePanel() { groupFolderRequest?.abort(); workspacePanel?.close(); }

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-workspace-folder]');
  if (!button) return;
  event.stopPropagation();
  void openWorkspacePanel(button);
}, true);

async function openWorkspacePanel(button) {
  closeWorkspacePanel();
  const { workspaceFolder: key, folderPrimary, folderReadOnly } = button.dataset;
  const request = new AbortController();
  const drawer = workspacePanel = openDrawer({ title: '세션 폴더', width: 500, focus: true,
    bodyHTML: `<p role="alert" data-folder-error></p><div data-folder-detail></div><div data-folder-editor></div>`,
    onClose() { request.abort(); workspacePanel = null; } });
  const detail = $('[data-folder-detail]', drawer);
  const error = $('[data-folder-error]', drawer);
  let busy = false;
  async function run(control, action) {
    if (busy) return;
    busy = control.disabled = true;
    error.textContent = '';
    try { await action(); }
    catch (err) { if (!request.signal.aborted) error.textContent = err.message; }
    finally { busy = control.disabled = false; }
  }
  const endpoint = folderEndpoint(key);
  const load = () => workspaceRequest(endpoint, { signal: request.signal });
  function show(folders) {
    if (request.signal.aborted) return;
    // Older relay servers can return local details to a remote viewer.
    if (!localFolderUI() && folders.trustSummary) {
      folders = {referenceCount:folders.referenceDirs?.length, trustState:folders.trustSummary.state};
    }
    const editable = localFolderUI() && folderReadOnly !== 'true' && folders.editable;
    paintWorkspaceDetail(detail, folders, editable);
    drawer.classList.toggle('folder-summary', !editable);
    if (!editable) {
      const back = document.createElement('button');
      back.className = 'ghost';
      back.textContent = '세션으로 돌아가기';
      back.onclick = drawer.close;
      detail.append(back);
      return;
    }
    workspaceFolderEditor($('[data-folder-editor]', drawer), folders, run, async (body) => {
      show(await workspaceRequest(endpoint, { method: 'PUT', body }));
      await workspaceChanged();
    });
  }
  detail.onclick = (event) => {
    const trust = event.target.closest('[data-approve-folder]');
    if (!trust) return;
    void run(trust.closest('fieldset'), async () => {
      const { revision } = await workspaceRequest(workspaceRegistry, { signal: request.signal });
      if (request.signal.aborted) return;
      await workspaceRequest(workspaceRegistry, { method: 'POST',
        body: { path: trust.dataset.approveFolder, revision, includeDescendants: false } });
      const refreshed = workspaceChanged();
      if (!request.signal.aborted) paintWorkspaceDetail(detail, await load(), true);
      await refreshed;
    });
  };
  detail.textContent = '폴더 정보를 불러오는 중…';
  await run(detail, async () => {
    if (key) show(await load());
    else show({ primaryCwd: folderPrimary, referenceDirs: [], trustSummary: { state: 'unknown', refs: [] } });
  });
  if (error.textContent) detail.textContent = '';
}
