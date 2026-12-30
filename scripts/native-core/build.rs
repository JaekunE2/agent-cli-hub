fn main() {
    napi_build::setup();
    println!("cargo:rerun-if-env-changed=HUB_UI_DIR");
    if std::env::var_os("HUB_UI_DIR").is_some() {
        panic!("Embedding UI scripts is disabled");
    }
}
