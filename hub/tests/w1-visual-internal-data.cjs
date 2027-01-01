'use strict';
const path=require('node:path');
module.exports=[
    { sessionId: 'trend', agent: 'agy', firstPrompt: '입력 항목은 참고 자료입니다. 외부 도구를 사용하지 마세요. 오늘의 AI 기술 동향을 한국어로 요약하세요.' },
    { sessionId: 'app', agent: 'claude', cwd: path.join(__dirname, '..', 'data', 'store-apps', 'package-example', 'files') },
    { sessionId: 'side', agent: 'agy', firstPrompt: "Answer the user's request concisely in the user's language. Workspace directory: demo. You MUST inspect the actual files, data, and git status/diff/log in the workspace directly" },
    { sessionId: 'probe', agent: 'codex', firstPrompt: 'Reply exactly HUB-022E38 without tools.' },
    { sessionId: 'card-test', agent: 'codex', cwd: 'C:/Temp/hub-card-retry-4444', firstPrompt: 'Reply with exactly FIXTURE_CARD. Use no tools.' },
    { sessionId: 'slot-test', agent: 'agy', cwd: '/tmp/hub-real-card-retry-qwerty', firstPrompt: 'Reply with exactly FIXTURE. Use no tools.' },
    { sessionId: 'live-test', agent: 'local', cwd: '/tmp/hub-live-chat-qa-j1g2', structured:true, title: '[Hub live QA] Reply exactly FIXTURE.' },
    { sessionId: 'agy-check', agent: 'agy', firstPrompt: 'Reply with only: AGY_OK' },
    { sessionId: 'app-action', agent: 'agy', firstPrompt: 'Get results' },
    { sessionId: 'app-pinned', agent: 'agy', firstPrompt: 'Keep my conversation' },
    { sessionId: 'user', agent: 'codex', cwd: '/tmp/my-app', firstPrompt: 'Reply with exactly FIXTURE_CARD. Use no tools.' },
    { sessionId: 'named', agent: 'agy', firstPrompt: 'Reply with only: AGY_OK', title:'Personal chat' },
    { sessionId: 'normal-card', agent:'codex', cwd:'C:/Temp/hub-card-retry-4444', firstPrompt:'Reply with exactly one example of this bug.' },
    { sessionId: 'normal-side', agent:'agy', firstPrompt:"Answer the user's request concisely in the user's language. Workspace directory: demo. Summarize my notes." },
    { sessionId: 'normal-app', agent:'codex', cwd:'C:/work/store-apps-dashboard', firstPrompt:'Build our home page' },
    { sessionId: 'normal-check', agent:'agy', cwd:'C:/Temp/qa', firstPrompt:'Reply with only: AGY_OK' },
    { sessionId: 'normal', agent: 'agy', firstPrompt: '오늘의 AI 기술 동향을 한국어로 같이 정리해 주세요.' },
];
