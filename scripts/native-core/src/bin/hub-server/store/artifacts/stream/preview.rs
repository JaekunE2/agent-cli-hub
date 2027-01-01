use base64::{engine::general_purpose::STANDARD,Engine};
use sha2::{Digest,Sha256};

const LOCKED:&str="default-src 'none'; frame-ancestors 'self'; style-src 'unsafe-inline'; img-src data:";
const PICKER:&str=include_str!(concat!(env!("CARGO_MANIFEST_DIR"),"/../../hub/public/artifact-element-bridge.js"));

// HTML normalizes line endings before checking an inline script's CSP hash.
// Only the bundled picker can run. The document stays in an opaque origin.
pub(super) fn response(menu:bool)->(String,Option<Vec<u8>>){
    if !menu{return (format!("sandbox; {LOCKED}"),None)}
    let js=PICKER.replace("\r\n","\n");
    let hash=STANDARD.encode(Sha256::digest(js.as_bytes()));
    let policy=format!("sandbox allow-scripts; {LOCKED}; base-uri 'none'; form-action 'none'; script-src 'sha256-{hash}'");
    let bytes=format!("\n<script data-hub-review-element>{js}</script>").into_bytes();
    (policy,Some(bytes))
}
