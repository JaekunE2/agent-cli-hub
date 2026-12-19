# Agent CLI Hub · Zero-Inbound E2EE 실시간 릴레이 Worker

내 PC로 들어오는 **인바운드 포트·터널을 전혀 열지 않고**, Hub가 **아웃바운드 HTTPS Push**만으로 실시간 세션을 공유할 수 있게 해주는 초경량 Cloudflare Worker + Durable Objects 템플릿입니다.

- 브라우저 복호화 키(`#k=...`)는 **URL Fragment**에만 존재하므로 릴레이 서버는 암호화된 바이트만 중계하며 대화 내용을 절대 열람할 수 없습니다.
- TTL 만료 시 Durable Object `alarm()`으로 자동 파기됩니다.
- 호스트가 Hub에서 **공유 중지**를 누르면 연결된 모든 뷰어가 즉시 종료되고 저장 데이터가 삭제됩니다.

## 1분 배포

```bash
cd relay-worker
npm install
npx wrangler login
# (선택) 방 생성 권한 제한용 비밀키 등록
npx wrangler secret put RELAY_SECRET
npm run deploy
```

배포 후 출력되는 `https://hub-share-relay.<your-subdomain>.workers.dev` 주소를 Hub의 **세션 공유 → E2EE 실시간 릴레이 설정**에 입력하면 바로 사용할 수 있습니다.
