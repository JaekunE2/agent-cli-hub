// Configured web apps have sidebar entries. Store apps open from My Apps.
'use strict';
let webAppList = [];
window.hubApprovedAppUrl = (id,port) => {
  if (!window.HUB_RELAY_NATIVE || window.HUB_RELAY_READONLY !== false) return '';
  const matches=webAppList.filter(a=>port ? a.sourcePort===port : a.id===id);
  if(matches.length!==1 || !matches[0].remoteUrl) return '';
  try {
    const url=new URL(matches[0].remoteUrl);
    if(url.protocol!=='https:'||url.port||url.username||url.password||url.search||url.hash||
       url.origin===location.origin||!url.hostname.includes('.')||
       /(?:\.(?:local|localhost|internal)|\.|\.\d+)$/.test(url.hostname))return '';
    return url.href;
  } catch {return ''}
};
window.hubLoadWebApps = () => window.HUB_RELAY_NATIVE && window.HUB_RELAY_READONLY===false ? fetchWebApps() : undefined;
let webAppsLoad;
async function fetchWebApps() {
  if(webAppsLoad)return webAppsLoad;
  webAppsLoad = api('/api/webapps').then(r=>{webAppList=r.apps||[];renderSide()})
    .catch(e=>{webAppList=[];uiErr('앱 목록', e)}).finally(()=>{webAppsLoad=null});
  return webAppsLoad;
}
async function viewApp(sel) {
  const gen=viewGen;
  const id = (sel || state.sel).id;
  if(window.HUB_NATIVE_WEB_APPS&&!webAppList.some(a=>a.id===id)){
    await fetchWebApps();
    if(gen!==viewGen)return;
  }
  if(window.HUB_RELAY_NATIVE&&!window.hubApprovedAppUrl(id)){
    setBar('<h2>웹 앱</h2>');
    $('#view').innerHTML='<div class="empty" role="status">'+esc(window.hubWebAppUnavailable())+'</div>';
    return;
  }
  const a = webAppList.find((x) => x.id === id) || { id, label: id };
  const src = esc(window.HUB_RELAY_NATIVE ? window.hubApprovedAppUrl(id) : hubWebAppBase(a.id) + '/');
  setBar(`<h2>${esc(a.icon || '🧩')} ${esc(a.label)}</h2><span class="sp"></span><a class="btnlike" href="${src}" target="_blank" rel="noopener noreferrer" title="새 탭에서 크게">새 탭</a>`);
  const v = $('#view'); v.onclick = null;
  v.innerHTML = `<iframe referrerpolicy="no-referrer" ${window.HUB_RELAY_NATIVE?'credentialless sandbox="allow-scripts allow-forms allow-downloads"':''} src="${src}" title="${esc(a.label)}" style="width:100%;height:100%;border:0;display:block;background:transparent"></iframe>`;
}
HubPlugins.register({
  id: 'web-apps',
  nav: () => (state.webApps ? webAppList.filter((a) => !a.storeApp)
    .map((a) => ({ key: `app:${a.id}`, icon: a.icon || '🧩', label: a.label || a.id })) : []),
  views: { app: (sel) => viewApp(sel) },
  open(param) {
    if (!param.startsWith('app:')) return false;
    select({ kind: 'app', id: param.slice(4) });
    return true;
  },
});
// the list (labels / icons) once the overview says apps are configured
setTimeout(function loadApps() {
  if (!state.webApps) {
    if(!window.HUB_NATIVE_WEB_APPS||state.nativeWebApps===undefined)setTimeout(loadApps,3000);
    return;
  }
  fetchWebApps();
}, 1500);
