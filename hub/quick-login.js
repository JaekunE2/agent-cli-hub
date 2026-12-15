'use strict';
module.exports=(wrong,available)=>`<!doctype html><html lang="ko"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Hub 임시 접속</title>
<style>
:root{color-scheme:light dark;font:1rem/1.6 system-ui}
body{max-width:22rem;margin:12vh auto;padding:1.25rem;word-break:keep-all}
input,button{font:inherit;border-radius:.5rem;padding:.75rem;width:100%;box-sizing:border-box}
input{margin:.5rem 0 1rem;letter-spacing:.25em}button{cursor:pointer}
</style>
<main><strong>Agent CLI Hub</strong><h1>임시 접속</h1>
${available?`<p>${wrong?'코드가 일치하지 않습니다. 다시 입력하세요.':'허브 PC에 표시된 코드를 입력하세요. 이 브라우저에서만 접속할 수 있습니다.'}</p>
<form action="/unlock" method="post">
<label>일회용 코드<input type="password" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{8}" required maxlength="8" autofocus></label>
<button>연결</button></form>`:'<p>이미 사용한 주소입니다. 허브 PC에서 새 주소를 열어 주세요.</p>'}
</main></html>`;
