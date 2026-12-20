'use strict'

module.exports = async function birdWeb(req, res, {call, base, readBody, page, esc, send}) {
  const html = (code, body) => send(res, code, 'text/html; charset=utf-8',
    page('버드 작업함', '<h1>AI Relay · 버드 작업함</h1>' + body), {
      'referrer-policy':'same-origin',
      'content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
      'x-content-type-options':'nosniff'
    })
  if (req.method === 'HEAD') return html(200, '')
  if (req.method === 'GET') {
    const item = call.web()
    if (!item) return html(200, '<p>대기 중인 요청이 없습니다.</p>')
    return html(200, `<h2>요청 내용</h2><pre style="white-space:pre-wrap;overflow-wrap:anywhere">${esc(item.text)}</pre>
      <p>허브가 요청을 등록한 뒤 24시간 안에 사용자 승인을 받고 답변을 전송하세요.</p>
      <form method="post">
        <input type="hidden" name="id" value="${esc(item.id)}">
        <label>답변 (최대 6,000자)<textarea name="text" rows="8" required maxlength="6000"></textarea></label>
        <button type="submit">승인받은 답변 전송</button>
      </form>`)
  }
  if (req.headers.origin && req.headers.origin !== new URL(base).origin)
    return html(403, '같은 작업함에서 전송해 주세요.')
  const form = new URLSearchParams(await readBody(req))
  const text = form.get('text')?.trim()
  if (!text || text.length > 6000) return html(400, '답변을 1~6,000자로 입력하세요.')
  const result = call({id:1,method:'tools/call',params:{
    name:'reply_request',arguments:{id:form.get('id'),text}
  }})
  return result?.result ? html(200, '답변을 전송했습니다.') :
    html(409, '만료되었거나 이미 답변한 요청입니다. 작업함을 다시 확인하세요.')
}
