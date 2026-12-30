use crate::Hub;
use axum::{
    Json, Router,
    body::Body,
    extract::{OriginalUri, Path, State},
    http::{HeaderMap, HeaderName, HeaderValue, Method, StatusCode, header},
    response::{IntoResponse, Response},
    routing::any,
};
use futures_util::stream::try_unfold;
use regex::Regex;
use reqwest::{Client, redirect::Policy};
use serde_json::json;
use std::{
    sync::{LazyLock, OnceLock},
    time::Duration,
};
use subtle::ConstantTimeEq;

const MAX_BODY_BYTES: usize = 4 * 1024 * 1024;

static ATTR_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r#"(\s(?:src|href|action)=["'])/([^/]|$)"#).unwrap());
static HEAD_RE: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)<head[^>]*>").unwrap());

fn http_client() -> Option<&'static Client> {
    static CLIENT: OnceLock<Option<Client>> = OnceLock::new();
    CLIENT
        .get_or_init(|| {
            Client::builder()
                .no_proxy()
                .redirect(Policy::none())
                .timeout(Duration::from_secs(15))
                .build()
                .ok()
        })
        .as_ref()
}

pub(crate) fn router() -> Router<Hub> {
    Router::new()
        .route("/local-proxy/{port}/{tok}", any(redirect_root))
        .route("/local-proxy/{port}/{tok}/", any(proxy_root))
        .route("/local-proxy/{port}/{tok}/{*rest}", any(proxy_rest))
}

fn json_error(status: StatusCode, msg: &str) -> Response {
    (status, Json(json!({ "error": msg }))).into_response()
}

fn authorize(h: &Hub, headers: &HeaderMap, port_str: &str, tok: &str) -> Result<u16, Response> {
    if !crate::sessions::local(headers) {
        return Err(json_error(
            StatusCode::FORBIDDEN,
            "proxy headers not allowed",
        ));
    }
    let Ok(port_num) = port_str.parse::<u32>() else {
        return Err(json_error(
            StatusCode::BAD_REQUEST,
            "invalid local proxy path",
        ));
    };
    let host = headers
        .get(header::HOST)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("");
    let origin_ok = match headers.get(header::ORIGIN).and_then(|v| v.to_str().ok()) {
        None => true,
        Some(origin) => {
            !host.is_empty()
                && (origin == format!("http://{host}") || origin == format!("https://{host}"))
        }
    };
    let tok_ok = !tok.is_empty() && bool::from(tok.as_bytes().ct_eq(h.auth.token.as_bytes()));
    if !tok_ok || !origin_ok {
        return Err(json_error(StatusCode::UNAUTHORIZED, "bad token"));
    }
    if !(1024..=65535).contains(&port_num)
        || port_num == u32::from(h.host.port)
        || port_num == u32::from(h.port)
    {
        return Err(json_error(StatusCode::FORBIDDEN, "port not allowed"));
    }
    Ok(port_num as u16)
}

async fn redirect_root(
    State(h): State<Hub>,
    headers: HeaderMap,
    Path((port_str, tok)): Path<(String, String)>,
    OriginalUri(uri): OriginalUri,
) -> Response {
    let port = match authorize(&h, &headers, &port_str, &tok) {
        Ok(p) => p,
        Err(resp) => return resp,
    };
    let query = uri.query().map(|q| format!("?{q}")).unwrap_or_default();
    let location = format!("/local-proxy/{port}/{tok}/{query}");
    let Ok(loc_val) = HeaderValue::from_str(&location) else {
        return json_error(StatusCode::BAD_REQUEST, "invalid location");
    };
    (
        StatusCode::FOUND,
        [
            (header::LOCATION, loc_val),
            (header::CACHE_CONTROL, HeaderValue::from_static("no-store")),
        ],
    )
        .into_response()
}

async fn proxy_root(
    State(h): State<Hub>,
    method: Method,
    headers: HeaderMap,
    Path((port_str, tok)): Path<(String, String)>,
    OriginalUri(uri): OriginalUri,
    body: Body,
) -> Response {
    proxy_inner(h, method, headers, port_str, tok, String::new(), uri, body).await
}

async fn proxy_rest(
    State(h): State<Hub>,
    method: Method,
    headers: HeaderMap,
    Path((port_str, tok, rest)): Path<(String, String, String)>,
    OriginalUri(uri): OriginalUri,
    body: Body,
) -> Response {
    proxy_inner(h, method, headers, port_str, tok, rest, uri, body).await
}

#[allow(clippy::too_many_arguments)]
async fn proxy_inner(
    h: Hub,
    method: Method,
    headers: HeaderMap,
    port_str: String,
    tok: String,
    rest: String,
    uri: axum::http::Uri,
    body: Body,
) -> Response {
    let port = match authorize(&h, &headers, &port_str, &tok) {
        Ok(p) => p,
        Err(resp) => return resp,
    };
    let Some(client) = http_client() else {
        return json_error(StatusCode::INTERNAL_SERVER_ERROR, "http client unavailable");
    };
    let req_method = match reqwest::Method::from_bytes(method.as_str().as_bytes()) {
        Ok(m) => m,
        Err(_) => return json_error(StatusCode::BAD_REQUEST, "invalid method"),
    };
    let body_bytes = match axum::body::to_bytes(body, MAX_BODY_BYTES).await {
        Ok(b) => b,
        Err(_) => return json_error(StatusCode::PAYLOAD_TOO_LARGE, "request body too large"),
    };

    let clean_rest = rest.strip_prefix('/').unwrap_or(&rest);
    let query = uri.query().map(|q| format!("?{q}")).unwrap_or_default();
    let upstream_url = format!("http://127.0.0.1:{port}/{clean_rest}{query}");

    let mut req = client.request(req_method, &upstream_url);
    for (name, value) in &headers {
        let lower = name.as_str();
        if matches!(
            lower,
            "host"
                | "connection"
                | "accept-encoding"
                | "x-token"
                | "cookie"
                | "authorization"
                | "content-length"
                | "transfer-encoding"
        ) {
            continue;
        }
        if let (Ok(rn), Ok(rv)) = (
            reqwest::header::HeaderName::from_bytes(name.as_str().as_bytes()),
            reqwest::header::HeaderValue::from_bytes(value.as_bytes()),
        ) {
            req = req.header(rn, rv);
        }
    }
    req = req.header(reqwest::header::HOST, format!("127.0.0.1:{port}"));
    if !matches!(method, Method::GET | Method::HEAD) && !body_bytes.is_empty() {
        req = req.body(body_bytes);
    }

    let resp = match req.send().await {
        Ok(r) => r,
        Err(e) => {
            return json_error(
                StatusCode::BAD_GATEWAY,
                &format!("127.0.0.1:{port} 서버에 연결할 수 없습니다: {e}"),
            );
        }
    };

    let status = StatusCode::from_u16(resp.status().as_u16()).unwrap_or(StatusCode::BAD_GATEWAY);
    let is_html = resp
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .is_some_and(|ct| ct.to_ascii_lowercase().contains("text/html"));

    let mut out_headers = HeaderMap::new();
    for (name, value) in resp.headers() {
        let lower = name.as_str();
        if matches!(
            lower,
            "connection"
                | "x-frame-options"
                | "transfer-encoding"
                | "keep-alive"
                | "upgrade"
                | "te"
                | "trailer"
        ) {
            continue;
        }
        if is_html && matches!(lower, "content-length" | "content-encoding") {
            continue;
        }
        if lower == "location" {
            if let Ok(loc_str) = value.to_str() {
                let rewritten = rewrite_location(loc_str, port, &tok);
                if let Ok(hv) = HeaderValue::from_str(&rewritten) {
                    out_headers.append(header::LOCATION, hv);
                    continue;
                }
            }
        }
        if let (Ok(hn), Ok(hv)) = (
            HeaderName::from_bytes(name.as_str().as_bytes()),
            HeaderValue::from_bytes(value.as_bytes()),
        ) {
            out_headers.append(hn, hv);
        }
    }

    if is_html {
        let html_bytes = match resp.bytes().await {
            Ok(b) => b,
            Err(e) => {
                return json_error(
                    StatusCode::BAD_GATEWAY,
                    &format!("upstream read error: {e}"),
                );
            }
        };
        let html = String::from_utf8_lossy(&html_bytes);
        let rewritten = rewrite_html(&html, port, &tok);
        let mut response = (status, rewritten).into_response();
        *response.headers_mut() = out_headers;
        return response;
    }

    let stream = try_unfold(resp, |mut r| async move {
        Ok::<_, reqwest::Error>(r.chunk().await?.map(|part| (part, r)))
    });
    let mut response = (status, Body::from_stream(stream)).into_response();
    *response.headers_mut() = out_headers;
    response
}

fn strip_prefix_ignore_ascii_case<'a>(s: &'a str, prefix: &str) -> Option<&'a str> {
    s.get(..prefix.len())
        .filter(|head| head.eq_ignore_ascii_case(prefix))
        .map(|_| &s[prefix.len()..])
}

pub(crate) fn rewrite_location(loc: &str, port: u16, tok: &str) -> String {
    let p1 = format!("http://127.0.0.1:{port}");
    let p2 = format!("http://localhost:{port}");
    let stripped = strip_prefix_ignore_ascii_case(loc, &p1)
        .filter(|r| r.is_empty() || r.starts_with('/'))
        .or_else(|| {
            strip_prefix_ignore_ascii_case(loc, &p2).filter(|r| r.is_empty() || r.starts_with('/'))
        });
    match stripped {
        Some(rest) if rest.starts_with('/') => format!("/local-proxy/{port}/{tok}{rest}"),
        Some(_) => format!("/local-proxy/{port}/{tok}/"),
        None if loc.starts_with('/') && !loc.starts_with("//") => {
            format!("/local-proxy/{port}/{tok}{loc}")
        }
        None => loc.to_owned(),
    }
}

pub(crate) fn rewrite_html(html: &str, port: u16, tok: &str) -> String {
    let base = format!("/local-proxy/{port}/{tok}");
    let base_json = serde_json::to_string(&base).unwrap_or_else(|_| format!("\"{base}\""));
    let shim = format!(
        "<script>(function(){{var B={base_json};function fx(u){{return typeof u==='string'&&u.charAt(0)==='/'&&u.charAt(1)!=='/'&&u.indexOf(B+'/')!==0?B+u:u}}\
var f=window.fetch;window.fetch=function(u,o){{return f.call(this,fx(u),o)}};\
var E=window.EventSource;if(E){{window.EventSource=function(u,o){{return new E(fx(u),o)}};window.EventSource.prototype=E.prototype}}\
var X=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){{arguments[1]=fx(u);return X.apply(this,arguments)}};\
var d=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src');Object.defineProperty(HTMLImageElement.prototype,'src',{{set:function(v){{d.set.call(this,fx(v))}},get:function(){{return d.get.call(this)}}}});\
}})();</script>"
    );
    let step1 = ATTR_RE.replace_all(html, |caps: &regex::Captures| {
        format!("{}{base}/{}", &caps[1], &caps[2])
    });
    HEAD_RE
        .replace(&step1, |caps: &regex::Captures| format!("{}{shim}", &caps[0]))
        .into_owned()
}

#[cfg(test)]
mod tests {
    use super::{rewrite_html, rewrite_location};

    #[test]
    fn rewrites_location_headers() {
        assert_eq!(
            rewrite_location("http://127.0.0.1:4123/hello.json", 4123, "tok-1"),
            "/local-proxy/4123/tok-1/hello.json"
        );
        assert_eq!(
            rewrite_location("HTTP://LOCALHOST:4123/a?b=1", 4123, "tok-1"),
            "/local-proxy/4123/tok-1/a?b=1"
        );
        assert_eq!(
            rewrite_location("http://127.0.0.1:4123", 4123, "tok-1"),
            "/local-proxy/4123/tok-1/"
        );
        assert_eq!(
            rewrite_location("/relative/path", 4123, "tok-1"),
            "/local-proxy/4123/tok-1/relative/path"
        );
        assert_eq!(
            rewrite_location("https://example.com/other", 4123, "tok-1"),
            "https://example.com/other"
        );
    }

    #[test]
    fn rewrites_html_and_injects_shim() {
        let input = r#"<!doctype html><html><head><title>Hi</title><script src="/assets/app.js"></script><link href="//cdn.example.com/a.css"></head><body><form action="/go"></form></body></html>"#;
        let out = rewrite_html(input, 5000, "abc-123");
        assert!(out.contains(r#"src="/local-proxy/5000/abc-123/assets/app.js""#));
        assert!(out.contains(r#"href="//cdn.example.com/a.css""#));
        assert!(out.contains(r#"action="/local-proxy/5000/abc-123/go""#));
        assert!(out.contains(r#"<head><script>(function(){var B="/local-proxy/5000/abc-123";"#));
    }
}
