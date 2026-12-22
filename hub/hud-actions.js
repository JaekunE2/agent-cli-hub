'use strict';
const {promisify} = require('node:util');
const execFile = promisify(require('node:child_process').execFile);
const buttons = [
  ['play','재생 / 일시정지',179,85], ['next','다음 곡',176,87],
  ['prev','이전 곡',177,88], ['up','볼륨 +',175,24], ['down','볼륨 −',174,25],
  ['mute','음소거 전환',173,164], ['home','홈',null,3], ['back','뒤로',null,4],
  ['recent','최근 앱',null,187], ['status','PC 상태 확인',0,null],
];

async function pcKey(key) {
  if (key === 0) {
    const os = require('node:os');
    return '사용 가능 메모리 ' + (os.freemem()/2**30).toFixed(1) + ' GB · 가동 ' + Math.floor(os.uptime()/60) + '분';
  }
  if (process.platform !== 'win32') throw Error();
  const script = "$ErrorActionPreference='Stop'; Add-Type -Path './sandbox-desktop-input.cs'; " +
    '[HubSandboxInput]::Press(' + key + ',$false,$false,$false)';
  await execFile('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],
    {cwd:__dirname,windowsHide:true,timeout:8000});
}

let profile = {word:'',portrait:''};
module.exports = async function hudActions(input, device, press=pcKey) {
  const {target,action,id} = input || {};
  if (target==='pc' && action==='profile') return {...profile};
  if (target==='pc' && action==='sync') {
    const {word,portrait=''}=input;
    if(typeof word!=='string'||word.length>30||word.replace(/[\s\p{P}]/gu,'').length<2 ||
       typeof portrait!=='string'||portrait.length>50000||!(/^[a-zA-Z0-9+/]*={0,2}$/).test(portrait))throw Error();
    profile={word,portrait};
    return {ok:true};
  }
  const column = target==='pc' ? 2 : target==='phone' ? 3 : 0;
  if (!column) throw Error();
  const available = buttons.filter(b=>b[column]!==null);
  if (action==='list') return {
    controls:available.map(([action,label])=>({action,label})),
    devices:target==='phone' ? await device.phones() : [],
  };
  const choice = available.find(b=>b[0]===action);
  if (!choice || (target==='pc' && id) || (target==='phone' && !id)) throw Error();
  const result = target==='pc' ? await press(choice[column]) : await device.phoneKey(id,choice[column]);
  return {ok:true,message:result || choice[1]+' 입력 전송됨'};
};
