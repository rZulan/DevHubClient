#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::{sync::Mutex, time::{Duration, Instant}};
use tauri::{AppHandle, Manager, State, Url, WebviewUrl, WebviewWindow, WebviewWindowBuilder};
use tauri_plugin_deep_link::DeepLinkExt;
use tauri_plugin_opener::OpenerExt;

const LOCAL_APP: &str = "site.dev-hub.workshop.dev";
const LOCAL_START: &str = "/desktop-start/index.html";
const FINISH_SIGN_IN: &str = "/desktop/complete";

struct SignInAttempt {
    state: String,
    verifier: String,
    expires: Instant,
    code: Option<String>,
}

#[derive(Default)]
struct DesktopSignIn(Mutex<Option<SignInAttempt>>);

fn workshop_origin(app: &AppHandle) -> Url {
    let origin = if app.config().identifier == LOCAL_APP {
        "http://localhost:5173"
    } else {
        "https://dev-hub.site"
    };
    Url::parse(origin).expect("valid Workshop origin")
}

fn startup_page(url: &Url, site: &Url) -> bool {
    if tauri::is_dev() {
        return url.origin() == site.origin() && url.path() == LOCAL_START;
    }
    matches!((url.scheme(), url.host_str()), ("http", Some("tauri.localhost")) | ("tauri", Some("localhost")))
        && url.port().is_none() && matches!(url.path(), "/" | "/index.html")
}

fn sign_in_page(url: &Url, site: &Url) -> bool {
    url.origin() == site.origin() && matches!(url.path(), "/login" | FINISH_SIGN_IN)
}

fn valid_sign_in_parameter(value: &str) -> bool {
    value.len() == 43 && value.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'-' || byte == b'_')
}

fn random_secret() -> Result<String, String> {
    let mut bytes = [0; 32];
    getrandom::fill(&mut bytes).map_err(|error| error.to_string())?;
    Ok(URL_SAFE_NO_PAD.encode(bytes))
}

#[tauri::command]
async fn open_workshop_sign_in(
    window: WebviewWindow,
    pending: State<'_, DesktopSignIn>,
    resume: bool,
) -> Result<Option<String>, String> {
    let site = workshop_origin(window.app_handle());
    let current = window.url().map_err(|error| error.to_string())?;
    let startup = startup_page(&current, &site);
    if window.label() != "main" || !(startup || sign_in_page(&current, &site)) {
        return Err("Browser sign-in is only available from Workshop’s sign-in screen.".into());
    }

    if resume && startup {
        let refresh = site.join("/api/auth/refresh").expect("valid refresh path");
        let has_session = window.cookies_for_url(refresh).is_ok_and(|cookies| {
            cookies.iter().any(|cookie| matches!(cookie.name(), "__Secure-DevHub.Refresh" | "DevHub.Refresh"))
        });
        if has_session {
            return Ok(Some(site.join("/workshop").expect("valid Workshop path").into()));
        }
    }

    let state = random_secret()?;
    let verifier = random_secret()?;
    let challenge = URL_SAFE_NO_PAD.encode(Sha256::digest(verifier.as_bytes()));
    let mut authorize = site.join("/desktop/authorize").expect("valid sign-in path");
    authorize.query_pairs_mut().append_pair("state", &state).append_pair("challenge", &challenge);

    *pending.0.lock().map_err(|error| error.to_string())? = Some(SignInAttempt {
        state, verifier, code: None, expires: Instant::now() + Duration::from_secs(600),
    });
    window.opener().open_url(authorize.as_str(), None::<&str>).map_err(|error| error.to_string())?;
    Ok(None)
}

#[tauri::command]
fn take_workshop_sign_in(window: WebviewWindow, pending: State<'_, DesktopSignIn>) -> Result<Option<Value>, String> {
    let site = workshop_origin(window.app_handle());
    let current = window.url().map_err(|error| error.to_string())?;
    if window.label() != "main" || current.origin() != site.origin() || current.path() != FINISH_SIGN_IN {
        return Err("Workshop can only complete sign-in on its sign-in page.".into());
    }

    let mut pending = pending.0.lock().map_err(|error| error.to_string())?;
    if pending.as_ref().is_some_and(|attempt| attempt.expires <= Instant::now()) {
        pending.take();
        return Ok(None);
    }
    if pending.as_ref().is_some_and(|attempt| attempt.code.is_some()) {
        return Ok(pending.take().map(|attempt| json!({"code": attempt.code, "verifier": attempt.verifier})));
    }
    Ok(None)
}

fn callback_parameters(url: &Url, scheme: &str) -> Option<(String, String)> {
    if url.scheme() != scheme || url.host_str() != Some("auth") || url.path() != "/callback"
        || url.query().is_some() || !url.username().is_empty() || url.password().is_some() || url.port().is_some()
    {
        return None;
    }

    let mut state = None;
    let mut code = None;
    for pair in url.fragment()?.split('&') {
        let (key, value) = pair.split_once('=')?;
        if !valid_sign_in_parameter(value) {
            return None;
        }
        match key {
            "state" if state.is_none() => state = Some(value.to_string()),
            "code" if code.is_none() => code = Some(value.to_string()),
            _ => return None,
        }
    }
    Some((state?, code?))
}

fn accept_browser_return(app: &AppHandle, url: &Url) -> bool {
    let scheme = if app.config().identifier == LOCAL_APP { "zhimera-workshop-dev" } else { "zhimera-workshop" };
    let Some((state, code)) = callback_parameters(url, scheme) else { return false };
    let pending = app.state::<DesktopSignIn>();
    let Ok(mut pending) = pending.0.lock() else { return false };
    let Some(attempt) = pending.as_mut() else { return false };
    if attempt.state != state || attempt.code.is_some() || attempt.expires <= Instant::now() {
        return false;
    }
    attempt.code = Some(code);
    attempt.expires = Instant::now() + Duration::from_secs(120);
    true
}

fn show_workshop(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

#[cfg(target_os = "windows")]
fn configure_window_corners(window: &WebviewWindow) {
    use windows::Win32::Graphics::Dwm::{
        DwmSetWindowAttribute, DWMWA_BORDER_COLOR, DWMWA_COLOR_NONE,
        DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND,
    };

    let Ok(hwnd) = window.hwnd() else { return };
    let border = DWMWA_COLOR_NONE;
    let corners = DWMWCP_ROUND;

    // Windows 10 leaves the undecorated frame in place when these attributes are unsupported.
    // The live window handle and both attribute values remain valid for these synchronous calls.
    unsafe {
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_BORDER_COLOR,
            std::ptr::from_ref(&border).cast(),
            std::mem::size_of_val(&border) as u32,
        );
        let _ = DwmSetWindowAttribute(
            hwnd,
            DWMWA_WINDOW_CORNER_PREFERENCE,
            std::ptr::from_ref(&corners).cast(),
            std::mem::size_of_val(&corners) as u32,
        );
    }
}

fn main() {
    tauri::Builder::default()
        .manage(DesktopSignIn::default())
        .plugin(tauri_plugin_single_instance::init(|app, _, _| show_workshop(app)))
        .plugin(tauri_plugin_deep_link::init())
        .plugin(tauri_plugin_opener::init())
        .invoke_handler(tauri::generate_handler![open_workshop_sign_in, take_workshop_sign_in])
        .setup(|app| {
            #[cfg(any(target_os = "windows", target_os = "linux"))]
            if tauri::is_dev() {
                app.deep_link().register_all()?;
            }

            let site = workshop_origin(app.handle());
            let start = if tauri::is_dev() {
                WebviewUrl::External(site.join(LOCAL_START)?)
            } else {
                WebviewUrl::App("index.html".into())
            };
            let handle = app.handle().clone();
            let window = WebviewWindowBuilder::new(app, "main", start)
                .title(app.config().product_name.as_deref().unwrap_or("Zphiro Workshop"))
                .inner_size(1280.0, 840.0)
                .min_inner_size(720.0, 540.0);
            #[cfg(target_os = "windows")]
            let window = window.decorations(false).shadow(false).initialization_script(format!(
                "({})({}, {}, {}, {}, {});",
                include_str!("window-frame.js"),
                json!(site.origin().ascii_serialization()),
                json!(app.config().product_name.as_deref().unwrap_or("Zphiro Workshop")),
                json!(include_str!("window-frame.css")),
                json!(base64::engine::general_purpose::STANDARD.encode(include_bytes!("../../public/brand/zhimera-wordmark.png"))),
                json!(base64::engine::general_purpose::STANDARD.encode(include_bytes!("../../public/brand/zhimera-wordmark-light.png"))),
            ));
            let _window = window
                .on_navigation(move |url| {
                    if startup_page(url, &site) || url.origin() == site.origin() {
                        return true;
                    }
                    if matches!(url.scheme(), "https" | "http") {
                        let _ = handle.opener().open_url(url.as_str(), None::<&str>);
                    }
                    false
                })
                .build()?;
            #[cfg(target_os = "windows")]
            configure_window_corners(&_window);

            let handle = app.handle().clone();
            app.deep_link().on_open_url(move |event| {
                if !event.urls().iter().any(|url| accept_browser_return(&handle, url)) {
                    return;
                }
                if let Some(window) = handle.get_webview_window("main") {
                    let site = workshop_origin(&handle);
                    let mut finish = site.join(FINISH_SIGN_IN).expect("valid sign-in path");
                    if let Ok(current) = window.url() {
                        if sign_in_page(&current, &site) {
                            finish.set_query(current.query());
                        }
                    }
                    let _ = window.navigate(finish);
                }
                show_workshop(&handle);
            });
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("could not run Zphiro Workshop");
}
