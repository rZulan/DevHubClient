fn main() {
    tauri_build::try_build(
        tauri_build::Attributes::new().app_manifest(
            tauri_build::AppManifest::new().commands(&["open_workshop_sign_in", "take_workshop_sign_in"]),
        ),
    )
    .expect("could not configure Workshop permissions");
}
