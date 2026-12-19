"""Upload an audio file through the official Clova Note web form."""
import argparse
import json
import re
import sys
import time
from urllib.parse import urlsplit

from clova_common import init_utf8_stdio
from clova_import import SessionExpired, api_get, ensure_note_session, load_session

HOME = "https://clovanote.naver.com/"
CREATE_PATH = re.compile(r"/v2/w/([A-Za-z0-9_-]+)/notes/?")
REMOTE_ID = re.compile(r"[A-Za-z0-9_-]{1,128}")


def report(**data):
    print(json.dumps(data, ensure_ascii=False), flush=True)


def create_response(response):
    url = urlsplit(response.url)
    return (url.hostname == "clovanote-api.naver.com" and response.request.method == "POST"
            and CREATE_PATH.fullmatch(url.path) is not None)


def submit(page, audio):
    page.goto(HOME, wait_until="domcontentloaded", timeout=20000)
    page.get_by_text("새 노트", exact=True).click(timeout=20000)
    with page.expect_response(create_response, timeout=90000) as pending:
        with page.expect_file_chooser(timeout=15000) as selection:
            page.get_by_text("파일 첨부", exact=True).click(timeout=15000)
        selection.value.set_files(audio)
    response = pending.value
    if not response.ok:
        raise RuntimeError("네이버가 새 노트 요청을 거부했습니다.")
    data = response.json()
    if data.get("code") not in (0, None):
        raise RuntimeError("네이버가 새 노트를 생성하지 못했습니다.")
    workspace_id = CREATE_PATH.fullmatch(urlsplit(response.url).path)[1]
    contents = data.get("contents") or data
    note_info = contents.get("noteInfo") or contents.get("note") or {}
    note_id = contents.get("noteId") or note_info.get("noteId")
    if not isinstance(note_id, str) or not REMOTE_ID.fullmatch(note_id):
        raise RuntimeError("생성된 네이버 노트 ID를 확인하지 못했습니다.")
    return workspace_id, note_id, response.request.headers


def upload_session(saved, headers):
    if not headers.get("note-session-id") or not headers.get("note-device-id"):
        raise RuntimeError("네이버 웹 업로드 세션을 확인하지 못했습니다.")
    return {**saved, "session_id": headers["note-session-id"],
            "device_id": headers["note-device-id"], "client_version": headers.get("note-client-version")}


def wait_ready(session, workspace_id, note_id, pause=time.sleep):
    path = f"/v2/w/{workspace_id}/notes/{note_id}"
    last_state = None
    for _ in range(37):
        try:
            detail = api_get(session, path, retries=1)
        except RuntimeError as err:
            if isinstance(err, SessionExpired):
                raise
            pause(10)
            continue
        info = detail.get("noteInfo") or {}
        recognition = info.get("recognitionStatus") or {}
        status = recognition.get("status")
        if status == "DONE":
            return
        if any(x in ("FAIL", "FAILED", "ERROR", "CANCELED", "CANCELLED")
               for x in (status, info.get("noteStatus"), (info.get("audioMergeStatus") or {}).get("status"))):
            raise RuntimeError("네이버가 오디오 변환을 완료하지 못했습니다. 원격 노트 상태를 확인하세요.")
        progress = recognition.get("recognitionProgress")
        new_state = (status, progress)
        if new_state != last_state:
            phase = "uploading" if status in (None, "INIT") else "transcribing"
            report(phase=phase, progress=progress if phase == "transcribing" and isinstance(progress, (float, int)) else None)
            last_state = new_state
        pause(10)
    raise RuntimeError("네이버 전사가 아직 끝나지 않았습니다. 전사 다시 확인을 눌러 이어갈 수 있습니다.")


def open_browser(pw):
    from playwright.sync_api import Error
    for channel in ["chrome", "msedge", None]:
        try:
            return pw.chromium.launch(channel=channel, headless=True, args=["--disable-gpu"])
        except Error:
            continue
    raise RuntimeError("Playwright에서 실행할 Chrome, Edge 또는 Chromium을 찾지 못했습니다.")


def browser_context(browser, session):
    context = browser.new_context(locale="ko-KR")
    context.add_cookies([
        {"name": name, "value": session["cookies"][name], "domain": ".naver.com",
         "path": "/", "secure": True, "httpOnly": True}
        for name in ("NID_AUT", "NID_SES") if session["cookies"].get(name)
    ])
    return context


def upload(session, audio):
    try:
        from playwright.sync_api import sync_playwright, TimeoutError as BrowserTimeout
    except ImportError as err:
        raise RuntimeError("오디오 업로드에는 Playwright가 필요합니다.") from err
    with sync_playwright() as pw:
        browser = open_browser(pw)
        try:
            context = browser_context(browser, session)
            page = context.new_page()
            workspace, note, headers = submit(page, audio)
            report(phase="uploading", workspaceId=workspace, noteId=note)
            # The web form opens a new workspace session. Poll with that session while its upload is in flight.
            live_session = upload_session(session, headers)
            wait_ready(live_session, workspace, note, lambda seconds: page.wait_for_timeout(seconds * 1000))
        except BrowserTimeout as err:
            raise RuntimeError("네이버 업로드 화면 또는 저장 결과를 확인하지 못했습니다. 원격 목록을 확인하세요.") from err
        finally:
            browser.close()


def main():
    init_utf8_stdio()
    ap = argparse.ArgumentParser()
    mode = ap.add_mutually_exclusive_group(required=True)
    mode.add_argument("--audio")
    mode.add_argument("--wait", nargs=2, metavar=("WORKSPACE_ID", "NOTE_ID"))
    args = ap.parse_args()
    session = load_session()
    if session is None:
        sys.exit("네이버 클로바노트 로그인 후 업로드하세요.")
    try:
        if args.wait:
            if not all(REMOTE_ID.fullmatch(value) for value in args.wait):
                raise RuntimeError("저장된 네이버 노트 식별자가 올바르지 않습니다.")
            ensure_note_session(session, args.wait[0])
            wait_ready(session, *args.wait)
        else:
            upload(session, args.audio)
        report(ok=True, phase="ready")
    except SessionExpired:
        sys.exit("네이버 세션이 만료되었습니다. 로그인한 뒤 전사 상태를 다시 확인하세요.")
    except Exception as err:
        sys.exit(str(err).splitlines()[0] if isinstance(err, RuntimeError) else
                 "네이버 업로드 또는 전사 조회를 완료하지 못했습니다.")


if __name__ == "__main__":
    main()
