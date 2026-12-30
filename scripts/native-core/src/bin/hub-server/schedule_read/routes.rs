use axum::{
    http::{header, HeaderMap, HeaderValue, Method, StatusCode},
    response::{IntoResponse, Response},
    routing::{any, get, post},
    Json, Router,
};
use serde_json::json;

pub fn router() -> Router<crate::Hub> {
    Router::new()
        .route(
            "/api/schedules",
            get(super::list)
                .post(crate::schedule_write::create)
                .fallback(allow_list),
        )
        .route("/api/schedules/", any(missing))
        .route(
            "/api/schedules/preview",
            post(crate::schedule_preview::preview).fallback(allow_post),
        )
        .route(
            "/api/schedules/{id}",
            get(super::detail)
                .patch(crate::schedule_write::change)
                .delete(crate::schedule_write::change)
                .fallback(allow_item),
        )
        .route("/api/schedules/{id}/", any(missing))
        .route(
            "/api/schedules/{id}/confirm-ended",
            post(crate::schedule_write::confirm).fallback(allow_post),
        )
        .route(
            "/api/schedules/{id}/run",
            post(crate::schedule_write::run).fallback(allow_post),
        )
        .route(
            "/api/schedules/{id}/resume",
            post(crate::schedule_write::change).fallback(allow_post),
        )
        .route(
            "/api/schedules/{id}/pause",
            post(crate::schedule_write::change).fallback(allow_post),
        )
        .route(
            "/api/schedules/{id}/hold",
            post(crate::schedule_write::change).fallback(allow_post),
        )
        .route(
            "/api/schedules/{id}/runs",
            get(super::runs).fallback(allow_get),
        )
        .route(
            "/api/schedules/{id}/runs/{run}/result",
            get(super::result).fallback(allow_get),
        )
        .route("/api/schedules/{id}/{*rest}", any(missing))
}

async fn allow_list(method: Method, headers: HeaderMap) -> Response {
    method_not_allowed(&method, &headers, "GET, POST")
}

async fn allow_item(method: Method, headers: HeaderMap) -> Response {
    method_not_allowed(&method, &headers, "GET, PATCH, DELETE")
}

async fn allow_post(method: Method, headers: HeaderMap) -> Response {
    method_not_allowed(&method, &headers, "POST")
}

async fn allow_get(method: Method, headers: HeaderMap) -> Response {
    method_not_allowed(&method, &headers, "GET")
}

async fn missing(method: Method, headers: HeaderMap) -> Response {
    missing_route(&method, &headers)
}

fn local_required() -> Response {
    (
        StatusCode::FORBIDDEN,
        Json(json!({"code":"LOCAL_REQUIRED","error":"Local access required"})),
    )
        .into_response()
}

fn method_not_allowed(method: &Method, headers: &HeaderMap, allow: &'static str) -> Response {
    if method != Method::GET && !super::local(headers) {
        return local_required();
    }
    let mut res = (
        StatusCode::METHOD_NOT_ALLOWED,
        Json(json!({"code":"METHOD_NOT_ALLOWED","error":"Method not allowed"})),
    )
        .into_response();
    res.headers_mut()
        .insert(header::ALLOW, HeaderValue::from_static(allow));
    res
}

fn missing_route(method: &Method, headers: &HeaderMap) -> Response {
    if method != Method::GET && !super::local(headers) {
        return local_required();
    }
    (
        StatusCode::NOT_FOUND,
        Json(json!({"code":"SCHEDULE_MISSING","error":"Schedule route not found"})),
    )
        .into_response()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;

    fn remote_headers() -> HeaderMap {
        let mut h = HeaderMap::new();
        h.insert("x-forwarded-for", HeaderValue::from_static("10.0.0.2"));
        h
    }

    async fn read_json(res: Response) -> (StatusCode, HeaderMap, Value) {
        let status = res.status();
        let headers = res.headers().clone();
        let bytes = axum::body::to_bytes(res.into_body(), 4096).await.unwrap();
        let body: Value = serde_json::from_slice(&bytes).unwrap();
        (status, headers, body)
    }

    #[test]
    fn router_registers_without_conflict() {
        let _ = router();
    }

    #[tokio::test]
    async fn local_required_response() {
        let (status, _, body) = read_json(local_required()).await;
        assert_eq!(status, StatusCode::FORBIDDEN);
        assert_eq!(body["code"], "LOCAL_REQUIRED");
        assert_eq!(body["error"], "Local access required");
    }

    #[tokio::test]
    async fn method_not_allowed_responses() {
        let (status, headers, body) =
            read_json(method_not_allowed(&Method::PUT, &HeaderMap::new(), "GET, POST")).await;
        assert_eq!(status, StatusCode::METHOD_NOT_ALLOWED);
        assert_eq!(headers.get(header::ALLOW).unwrap(), "GET, POST");
        assert_eq!(body["code"], "METHOD_NOT_ALLOWED");
        assert_eq!(body["error"], "Method not allowed");

        let (status, headers, body) =
            read_json(method_not_allowed(&Method::GET, &remote_headers(), "POST")).await;
        assert_eq!(status, StatusCode::METHOD_NOT_ALLOWED);
        assert_eq!(headers.get(header::ALLOW).unwrap(), "POST");
        assert_eq!(body["code"], "METHOD_NOT_ALLOWED");

        let (status, _, body) =
            read_json(method_not_allowed(&Method::POST, &remote_headers(), "GET")).await;
        assert_eq!(status, StatusCode::FORBIDDEN);
        assert_eq!(body["code"], "LOCAL_REQUIRED");
    }

    #[tokio::test]
    async fn missing_route_responses() {
        let (status, _, body) =
            read_json(missing_route(&Method::GET, &HeaderMap::new())).await;
        assert_eq!(status, StatusCode::NOT_FOUND);
        assert_eq!(body["code"], "SCHEDULE_MISSING");
        assert_eq!(body["error"], "Schedule route not found");

        let (status, _, body) =
            read_json(missing_route(&Method::GET, &remote_headers())).await;
        assert_eq!(status, StatusCode::NOT_FOUND);
        assert_eq!(body["code"], "SCHEDULE_MISSING");

        let (status, _, body) =
            read_json(missing_route(&Method::POST, &remote_headers())).await;
        assert_eq!(status, StatusCode::FORBIDDEN);
        assert_eq!(body["code"], "LOCAL_REQUIRED");
    }
}
