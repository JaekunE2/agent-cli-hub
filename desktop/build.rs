fn main() {
    println!("cargo:rustc-check-cfg=cfg(hub_packaged)");
    println!("cargo:rerun-if-env-changed=HUB_PAYLOAD_MANIFEST");
    let file = std::path::PathBuf::from(std::env::var_os("OUT_DIR").unwrap()).join("integrity.json");
    if let Some(source) = std::env::var_os("HUB_PAYLOAD_MANIFEST") {
        println!("cargo:rustc-cfg=hub_packaged");
        let source = std::path::PathBuf::from(source);
        assert!(source.metadata().is_ok_and(|f| f.len() > 0), "Empty package manifest");
        println!("cargo:rerun-if-changed={}", source.display());
        std::fs::copy(source, file).expect("Missing packaged file manifest");
    } else {
        std::fs::write(file, "").unwrap();
    }
    let manifest = tauri_build::AppManifest::new().commands(&[
        "connect_hub",
        "supplement_hub",
        "pick_folder",
        "window_action",
        "notify_terminal",
        "notify_attention",
    ]);
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(manifest))
        .expect("Could not build Agent CLI Hub");
}
