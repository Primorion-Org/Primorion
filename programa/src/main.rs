//! The desktop program: a window, an icon in the tray and the server of the Primorion, started and ended with it.
//! The screen is the one the server gives. It has no access to this program: no command is exposed to it.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod atualizar;
mod componente;
mod som;

use std::{
    fs::File,
    io::{BufRead, BufReader, Write},
    path::{Path, PathBuf},
    process::{Child, ChildStdin, Command, Stdio},
    sync::{
        atomic::{AtomicU64, Ordering},
        Mutex,
    },
    thread,
    time::{Duration, Instant},
};

use tauri::{
    menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    webview::{Color, NewWindowResponse, WebviewWindowBuilder},
    AppHandle, Manager, RunEvent, Url, WebviewUrl, WindowEvent, Wry,
};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_opener::OpenerExt;

const WINDOW: &str = "principal";
/// The window with only the installer of an item.
const BOX: &str = "caixa";
const TRAY: &str = "bandeja";
/// The small window beside the clock, in the place of the menu of Windows.
const PANEL: &str = "painel";
const PANEL_WIDTH: f64 = 256.0;
/// Links of the local page. They are caught before any navigation, so nothing is ever requested.
const ACTIONS: &str = "acao.harness";
/// Told to every page before it loads: this is the window of the program. It gives no access to anything.
const MAXIMIZED: &str = "dispatchEvent(new CustomEvent('primorion-janela', { detail: ";
/// A step in progress has this long to be undone before the server is ended anyway.
const PATIENCE: Duration = Duration::from_secs(60);

#[derive(Default)]
struct Server {
    child: Option<Child>,
    input: Option<ChildStdin>,
    /// A file of an item opened with two clicks while the server was still starting.
    waiting: Option<PathBuf>,
    address: Option<Url>,
    /// What opens the page, each one once. The page alone gives nothing to who asks for it.
    entrances: Vec<String>,
    ending: bool,
    stopped: bool,
    /// The installer of a new version, opened after the server has ended.
    update: Option<PathBuf>,
    /// Whether the Primorion opens again after it. Not when the person was closing it.
    again: bool,
    /// Which start this is: an answer from an older one is ignored.
    turn: u64,
}
type State = Mutex<Server>;
/// The item of the tray that says whether it starts with Windows.
struct Along(CheckMenuItem<Wry>);
/// The item of the tray that stops the agents and lets them work again.
struct Agents(MenuItem<Wry>);
/// The window beside the clock: where the icon was clicked, the height that the page asked for and whether it should be seen.
struct Panel { at: tauri::PhysicalPosition<f64>, height: f64, wanted: bool, building: bool, opened: Option<Instant> }
/// How long a click on the icon waits for a second one.
const TWICE: Duration = Duration::from_millis(280);
static CLICKS: AtomicU64 = AtomicU64::new(0);
type PanelState = Mutex<Panel>;
/// The menu of the tray and the item that appears first in it while there is a new version.
struct News { menu: Menu<Wry>, item: MenuItem<Wry>, shown: Mutex<bool> }

fn main() {
    if atualizar::run() {
        return;
    }
    if !componente::ready() {
        return;
    }
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, args, folder| {
            // Two clicks on a file bring only the installer. The window of the program stays as it was, open or in the tray.
            match given(args, folder.as_ref()) {
                Some(file) => hand_over(app, file),
                None => open(app),
            }
        }))
        .plugin(tauri_plugin_autostart::Builder::new().arg("--discreto").build())
        .plugin(tauri_plugin_opener::init())
        .manage(State::default())
        .manage(PanelState::new(Panel { at: tauri::PhysicalPosition::new(0.0, 0.0), height: 330.0, wanted: false, building: false, opened: None }))
        .setup(|app| {
            let app = app.handle();
            tray(app)?;
            app.state::<State>().lock().unwrap().waiting = given(std::env::args().collect(), &std::env::current_dir().unwrap_or_default());
            window(app, !quiet() && !in_browser())?;
            start(app);
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("the program could not be prepared")
        .run(|app, event| match event {
            // Closing the window keeps the work going; the icon in the tray shows that it is open.
            RunEvent::WindowEvent { label, event: WindowEvent::CloseRequested { api, .. }, .. } if label == WINDOW => {
                api.prevent_close();
                if let Some(window) = app.get_webview_window(WINDOW) {
                    let _ = window.hide();
                }
            }
            // The button of the bar changes with the window, whoever maximized it.
            RunEvent::WindowEvent { label, event: WindowEvent::Resized(_), .. } if label == WINDOW => {
                if let Some(window) = app.get_webview_window(WINDOW) {
                    let _ = window.eval(format!("{MAXIMIZED}{} }}))", window.is_maximized().unwrap_or(false)));
                }
            }
            // Like a menu: it leaves when the person clicks elsewhere.
            RunEvent::WindowEvent { label, event: WindowEvent::Focused(false), .. } if label == PANEL => put_away(app),
            RunEvent::Exit => {
                // Dropping the input also asks the server to end.
                app.state::<State>().lock().unwrap().input.take();
            }
            _ => {}
        });
}

fn window(app: &AppHandle, visible: bool) -> tauri::Result<()> {
    let (inside, outside) = (app.clone(), app.clone());
    WebviewWindowBuilder::new(app, WINDOW, WebviewUrl::App(format!("index.html#{}", look()).into()))
        .title("Primorion")
        .inner_size(1360.0, 860.0)
        .min_inner_size(420.0, 560.0)
        .center()
        .decorations(!own_bar())
        .shadow(true)
        // Files dropped on the window go to the page, which shows the installer.
        .disable_drag_drop_handler()
        // “Colar”, in the menu of the right button, reads what was copied. Only the page of the Primorion opens here, so Windows does not need to ask.
        .enable_clipboard_access()
        .initialization_script(format!("window.primorionJanela = {{ barra: {} }};", own_bar()))
        .visible(visible)
        .background_color(behind())
        .on_navigation(move |url| {
            if url.host_str() == Some(ACTIONS) {
                match url.path() {
                    "/tentar" => start(&inside),
                    "/fechar" => end_now(&inside),
                    _ => {}
                }
                return false;
            }
            let own = is_local_page(url) || inside.state::<State>().lock().unwrap().address.as_ref().is_some_and(|a| a.origin() == url.origin());
            if !own {
                open_outside(&inside, url);
            }
            own
        })
        .on_new_window(move |url, _| {
            if url.host_str() == Some(ACTIONS) {
                frame(&outside, url.path());
            } else {
                open_outside(&outside, &url);
            }
            NewWindowResponse::Deny
        })
        .build()?;
    Ok(())
}

/// The file of an item in what Windows passed to the program. Anything else that comes there is ignored.
fn given(args: Vec<String>, folder: &Path) -> Option<PathBuf> {
    args.into_iter().skip(1).map(|a| folder.join(a)).find(|f| {
        let kind = f.extension().and_then(|e| e.to_str()).unwrap_or("").to_lowercase();
        // The long names are the ones of the files made until 0.32.
        matches!(kind.strip_prefix("primorion-").or(kind.strip_prefix('p')).unwrap_or(""), "tema" | "agente" | "skill" | "fluxo") && f.is_file()
    })
}
/// Only the path goes to the server. The person sees what is inside and decides there.
fn hand_over(app: &AppHandle, file: PathBuf) {
    let path = file.to_string_lossy().into_owned();
    if path.contains(['\n', '\r']) {
        return;
    }
    let state = app.state::<State>();
    let mut server = state.lock().unwrap();
    if server.address.is_none() {
        server.waiting = Some(file);
        return;
    }
    if let Some(input) = server.input.as_mut() {
        let _ = input.write_all(format!("arquivo {path}\n").as_bytes());
        let _ = input.flush();
    }
    drop(server);
    let app = app.clone();
    thread::spawn(move || {
        thread::sleep(std::time::Duration::from_millis(250));
        if let Some(window) = app.get_webview_window(BOX) {
            // Already open: the next file takes the place of the one that is there.
            let _ = window.eval("dispatchEvent(new Event('primorion-arquivo'))");
            let _ = window.unminimize();
            let _ = window.set_focus();
        } else if installer_box(&app).is_err() {
            later(&app, open);
        }
    });
}
/// Built outside the main thread: Windows would wait for itself forever.
fn installer_box(app: &AppHandle) -> tauri::Result<()> {
    let Some(mut url) = entrance(app) else { return Ok(()) };
    let (origin, inside) = (url.origin(), app.clone());
    url.set_fragment(Some("/instalador"));
    WebviewWindowBuilder::new(app, BOX, WebviewUrl::External(url))
        .title("Instalador do Primorion")
        .inner_size(820.0, 640.0)
        .min_inner_size(560.0, 480.0)
        .center()
        .decorations(false)
        .shadow(true)
        .visible(false)
        .background_color(behind())
        .on_navigation(move |url| url.origin() == origin)
        .on_new_window(move |url, _| {
            if url.host_str() == Some(ACTIONS) {
                boxed(&inside, url.path());
            } else {
                open_outside(&inside, &url);
            }
            NewWindowResponse::Deny
        })
        .build()?;
    // It appears when the page says that it is drawn. If it never says, it appears anyway, and shows why.
    let app = app.clone();
    thread::spawn(move || {
        thread::sleep(Duration::from_secs(4));
        if let Some(window) = app.get_webview_window(BOX) {
            let _ = window.show();
        }
    });
    Ok(())
}
/// What the installer asks. The way to open is only letters, numbers, traces and bars.
fn boxed(app: &AppHandle, what: &str) {
    let Some(window) = app.get_webview_window(BOX) else { return };
    match what {
        "/arrastar" => drop(window.start_dragging()),
        "/caixa-pronta" => {
            let _ = window.show();
            let _ = window.set_focus();
        }
        "/fechar-caixa" => drop(window.close()),
        _ => {
            if let Some(way) = what.strip_prefix("/abrir/") {
                go_to(app, way);
            }
        }
    }
}

/// Opens a screen, where the person chose. The way is only letters, numbers, traces and bars.
fn go_to(app: &AppHandle, way: &str) {
    if !way.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '/' | '_')) {
        return;
    }
    if in_browser() {
        if let Some(mut url) = entrance(app) {
            url.set_fragment(Some(&format!("/{way}")));
            return open_outside(app, &url);
        }
    }
    if let Some(main) = app.get_webview_window(WINDOW) {
        let _ = main.eval(format!("location.hash = '#/{way}'"));
    }
    show(app);
}
/// What the bar drawn by the Primorion asks. Only the window moves: nothing here reads or changes anything else.
fn frame(app: &AppHandle, what: &str) {
    let Some(window) = app.get_webview_window(WINDOW) else { return };
    let _ = match what {
        "/arrastar" => window.start_dragging(),
        "/minimizar" => window.minimize(),
        "/maximizar" if window.is_maximized().unwrap_or(false) => window.unmaximize(),
        "/maximizar" => window.maximize(),
        // The same as the X of Windows: the work goes on, and the icon stays in the tray.
        "/esconder" => window.hide(),
        // The size of everything, chosen in Configurações. Only the ones that the page offers.
        "/tamanho/80" => window.set_zoom(0.8),
        "/tamanho/90" => window.set_zoom(0.9),
        "/tamanho/100" => window.set_zoom(1.0),
        "/tamanho/110" => window.set_zoom(1.1),
        "/tamanho/125" => window.set_zoom(1.25),
        "/tamanho/150" => window.set_zoom(1.5),
        _ => Ok(()),
    };
}
/// Whether the bar of the window is the one of the Primorion. The person can go back to the one of Windows.
fn own_bar() -> bool {
    !std::fs::read_to_string(data_folder().join("barra")).is_ok_and(|t| t.trim() == "windows")
}
/// How the pages of the program itself look: the theme, whether they draw the bar, and the scene of the time of the year.
fn look() -> String {
    // Two answers for each season, in the order of SEASONS. Only the four known ones go on to the address of the page.
    let kept = std::fs::read_to_string(data_folder().join("cena")).unwrap_or_default();
    let scene: Vec<_> = kept.trim().split('-').filter(|s| matches!(*s, "auto" | "on" | "still" | "off")).collect();
    let scene = if scene.len() >= 2 && scene.len() % 2 == 0 { scene.join("-") } else { "on-on".into() };
    let moves = match std::fs::read_to_string(data_folder().join("mover")).unwrap_or_default().trim() {
        "auto" => "auto",
        "still" => "still",
        _ => "on",
    };
    format!("{}{}+cena-{scene}+mover-{moves}", if dark() { "escuro" } else { "claro" }, if own_bar() { "+barra" } else { "" })
}
/// The theme chosen in the Primorion, kept from the last opening: the first page appears before the server can say it.
fn dark() -> bool {
    match std::fs::read_to_string(data_folder().join("tema")).unwrap_or_default().trim() {
        "dark" => true,
        "light" => false,
        _ => system_dark(),
    }
}
/// The theme of the apps in Windows. Without an answer, light.
#[cfg(windows)]
fn system_dark() -> bool {
    windows_registry::CURRENT_USER
        .open(r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize")
        .and_then(|key| key.get_u32("AppsUseLightTheme"))
        .is_ok_and(|light| light == 0)
}
#[cfg(not(windows))]
fn system_dark() -> bool {
    false
}
/// Whether the person chose the browser as the place where the Primorion opens.
fn in_browser() -> bool {
    std::fs::read_to_string(data_folder().join("abrir")).is_ok_and(|t| t.trim() == "browser")
}
/// The colour behind the pages: what shows while one gives place to the other.
fn behind() -> Color {
    if dark() { Color(0x1e, 0x1f, 0x22, 255) } else { Color(0xf3, 0xf6, 0xf9, 255) }
}
fn is_local_page(url: &Url) -> bool {
    url.scheme() == "tauri" || url.host_str() == Some("tauri.localhost") || url.as_str() == "about:blank"
}
/// The address of the server with an entrance, taken from the ones that it gave. It is told, and gives another.
fn entrance(app: &AppHandle) -> Option<Url> {
    let state = app.state::<State>();
    let mut server = state.lock().unwrap();
    let mut url = server.address.clone()?;
    if !server.entrances.is_empty() {
        let code = server.entrances.remove(0);
        url.query_pairs_mut().append_pair("entrada", &code);
        if let Some(input) = server.input.as_mut() {
            let _ = input.write_all(format!("entrada {code}\n").as_bytes());
            let _ = input.flush();
        }
    }
    Some(url)
}
/// Only web pages go to the browser: a page must not open programs or files.
fn open_outside(app: &AppHandle, url: &Url) {
    if !matches!(url.scheme(), "http" | "https") {
        return;
    }
    // Outside the main thread, that at this moment is still answering the page that asked.
    let (app, url) = (app.clone(), url.to_string());
    thread::spawn(move || {
        if !by_explorer(&url) {
            let _ = app.opener().open_url(&url, None::<&str>);
        }
    });
}
/// Windows opens the address in the browser of the person, in a process of its own. The Explorer misreads the ones with parameters, that go by the handler of addresses.
#[cfg(windows)]
fn by_explorer(url: &str) -> bool {
    if url.contains('#') {
        return false;
    }
    let windows = PathBuf::from(std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into()));
    if url.contains(['?', '&', ',', '=']) {
        return Command::new(windows.join("System32").join("rundll32.exe")).arg("url.dll,FileProtocolHandler").arg(url).spawn().is_ok();
    }
    Command::new(windows.join("explorer.exe")).arg(url).spawn().is_ok()
}
#[cfg(not(windows))]
fn by_explorer(_: &str) -> bool {
    false
}

/// Started with Windows: only the icon in the tray.
fn quiet() -> bool {
    std::env::args().any(|a| a == "--discreto")
}
/// The person asked for the Primorion: it opens where they chose. While there is no address yet, the window says what happens.
fn open(app: &AppHandle) {
    if in_browser() {
        if let Some(url) = entrance(app) {
            return open_outside(app, &url);
        }
    }
    show(app);
}
fn show(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(WINDOW) {
        let _ = window.show();
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}
/// Shows the page of the program itself: opening, ending or an error.
fn page(app: &AppHandle, what: &str) {
    let Some(window) = app.get_webview_window(WINDOW) else { return };
    let base = if cfg!(windows) { "http://tauri.localhost/index.html" } else { "tauri://localhost/index.html" };
    if let Ok(mut url) = Url::parse(base) {
        url.set_fragment(Some(&format!("{}&{what}", look())));
        let _ = window.navigate(url);
    }
}
fn encoded(text: &str) -> String {
    text.bytes().map(|b| if b.is_ascii_alphanumeric() { (b as char).to_string() } else { format!("%{b:02X}") }).collect()
}
fn failed(app: &AppHandle, reason: &str) {
    renew_panel(app);
    hint(app, "Primorion: não abriu");
    page(app, &format!("erro={}", encoded(reason)));
    show(app);
}
fn hint(app: &AppHandle, text: &str) {
    if let Some(tray) = app.tray_by_id(TRAY) {
        let _ = tray.set_tooltip(Some(text));
    }
}

// --- The server ---

fn data_folder() -> PathBuf {
    let base = std::env::var_os("LOCALAPPDATA").map(PathBuf::from).unwrap_or_else(std::env::temp_dir);
    base.join("AgentHarness")
}

fn command(app: &AppHandle) -> Result<Command, String> {
    // Node.js does not understand the `\\?\` form of a path.
    let base = dunce::simplified(&app.path().resource_dir().map_err(|e| e.to_string())?).join("recursos");
    let node = base.join(if cfg!(windows) { "node.exe" } else { "node" });
    let harness = base.join("harness");
    if !node.exists() || !harness.join("package.json").exists() {
        return Err("A instalação está incompleta. Instale de novo: os seus dados não são apagados.".into());
    }
    let folder = data_folder();
    let _ = std::fs::create_dir_all(&folder);
    // What the last opening wrote is the proof of why it closed: it is kept once.
    let _ = std::fs::rename(folder.join("programa.log"), folder.join("programa.anterior.log"));
    let mut command = Command::new(node);
    command
        .arg("--disable-warning=ExperimentalWarning")
        .arg(harness.join("src").join("api").join("server.ts"))
        .arg("--programa")
        .current_dir(&harness)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(File::create(folder.join("programa.log")).map(Stdio::from).unwrap_or_else(|_| Stdio::null()));
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000); // CREATE_NO_WINDOW: never a terminal.
    }
    Ok(command)
}

fn start(app: &AppHandle) {
    let state = app.state::<State>();
    let mut server = state.lock().unwrap();
    if server.child.is_some() || server.ending {
        return;
    }
    hint(app, "Primorion: abrindo");
    server.turn += 1;
    let turn = server.turn;
    let mut child = match command(app).and_then(|mut c| c.spawn().map_err(|e| e.to_string())) {
        Ok(child) => child,
        Err(reason) => {
            drop(server);
            return later(app, move |app| failed(app, &reason));
        }
    };
    server.input = child.stdin.take();
    let output = child.stdout.take().expect("the output was asked for");
    server.child = Some(child);
    drop(server);
    page(app, "");

    let app = app.clone();
    thread::spawn(move || {
        let mut reason = String::from("O Primorion parou sozinho. O motivo pode estar em programa.log, na pasta AgentHarness dos seus dados.");
        for line in BufReader::new(output).lines().map_while(Result::ok) {
            let Ok(told) = serde_json::from_str::<serde_json::Value>(&line) else { continue };
            match told["estado"].as_str() {
                Some("ajustes") => {
                    let _ = std::fs::write(data_folder().join("tema"), told["tema"].as_str().unwrap_or("system"));
                    let _ = std::fs::write(data_folder().join("abrir"), told["abrir"].as_str().unwrap_or("window"));
                    let _ = std::fs::write(data_folder().join("barra"), told["barra"].as_str().unwrap_or("primorion"));
                    let _ = std::fs::write(data_folder().join("cena"), told["cena"].as_str().unwrap_or("on-on"));
                    let _ = std::fs::write(data_folder().join("mover"), told["mover"].as_str().unwrap_or("on"));
                    later(&app, |app| {
                        if let Some(window) = app.get_webview_window(WINDOW) {
                            // Only when it changed: Windows redraws the whole window.
                            if window.is_decorated().is_ok_and(|now| now == own_bar()) {
                                let _ = window.set_decorations(!own_bar());
                            }
                        }
                    });
                }
                Some("aberto") => {
                    let Some(url) = told["endereco"].as_str().and_then(|a| Url::parse(a).ok()).filter(|u| u.host_str() == Some("127.0.0.1")) else { continue };
                    let version = told["versao"].as_str().unwrap_or("").to_owned();
                    let waiting = {
                        let state = app.state::<State>();
                        let mut server = state.lock().unwrap();
                        server.address = Some(url);
                        server.entrances = told["entradas"].as_str().unwrap_or("").split_whitespace().map(str::to_owned).collect();
                        server.waiting.take()
                    };
                    later(&app, renew_panel);
                    if let Some(file) = waiting {
                        hand_over(&app, file);
                    }
                    later(&app, move |app| {
                        hint(app, &format!("Primorion {version}: aberto"));
                        if let (Some(window), Some(url)) = (app.get_webview_window(WINDOW), entrance(app)) {
                            let _ = window.set_background_color(Some(behind()));
                            let _ = window.navigate(url);
                        }
                        if in_browser() && !quiet() {
                            open(app);
                        }
                    });
                }
                Some("entrada") => {
                    if let Some(code) = told["codigo"].as_str() {
                        app.state::<State>().lock().unwrap().entrances.push(code.to_owned());
                    }
                }
                Some(state @ ("parado" | "trabalhando")) => {
                    let stopped = state == "parado";
                    app.state::<State>().lock().unwrap().stopped = stopped;
                    later(&app, move |app| {
                        if let Some(item) = app.try_state::<Agents>() {
                            let _ = item.0.set_text(if stopped { "Religar os agentes" } else { "Parar os agentes" });
                            let _ = item.0.set_enabled(true);
                        }
                    });
                }
                Some(state @ ("atualizar" | "atualizar-ao-sair")) => {
                    let now = state == "atualizar";
                    // Only a file that the server itself put in the data folder, after confirming the signature.
                    let file = told["arquivo"].as_str().map(PathBuf::from).and_then(|f| dunce::canonicalize(f).ok());
                    let own = dunce::canonicalize(data_folder()).ok();
                    if let (Some(file), Some(own)) = (file, own) {
                        if file.starts_with(&own) && file.extension().is_some_and(|e| e == "exe") {
                            {
                                let state = app.state::<State>();
                                let mut server = state.lock().unwrap();
                                // An order to update and open again is not undone by the ending that it started.
                                if server.update.is_none() {
                                    server.update = Some(file);
                                    server.again = now;
                                }
                            }
                            if now {
                                later(&app, end_calmly);
                            }
                        }
                    }
                }
                Some("som") => {
                    let (now, quiet) = (told["agora"] == "sim", told["quieto"] == "sim");
                    // A window that is hidden or minimized never has the focus.
                    let in_front = || app.webview_windows().values().any(|w| w.is_focused().unwrap_or(false));
                    if now || !(quiet && in_front()) {
                        som::play(told["qual"].as_str().unwrap_or(""), told["volume"].as_str().unwrap_or(""), now);
                    }
                }
                Some("versao-nova") => {
                    // It comes from the server: only a version number goes to the menu.
                    let version: String = told["versao"].as_str().unwrap_or("").chars().filter(|c| c.is_ascii_digit() || *c == '.').take(24).collect();
                    later(&app, move |app| news(app, &version));
                }
                Some("encerrando") => {
                    let step = encoded(told["passo"].as_str().unwrap_or(""));
                    later(&app, move |app| page(app, &format!("desligando={step}")));
                }
                Some("erro") => reason = told["motivo"].as_str().unwrap_or("erro desconhecido").to_owned(),
                _ => {}
            }
        }
        // The output is over: the server ended. Expected only when it was asked for.
        let state = app.state::<State>();
        let mut server = state.lock().unwrap();
        if server.turn != turn || server.ending {
            return;
        }
        if let Some(mut child) = server.child.take() {
            let _ = child.wait();
        }
        server.input = None;
        server.address = None;
        server.entrances.clear();
        drop(server);
        later(&app, move |app| failed(app, &reason));
    });
}
fn later(app: &AppHandle, work: impl FnOnce(&AppHandle) + Send + 'static) {
    let own = app.clone();
    let _ = app.run_on_main_thread(move || work(&own));
}

/// Undoes the step in progress, saves and ends. The window and the tray say so meanwhile.
fn end_calmly(app: &AppHandle) {
    {
        let state = app.state::<State>();
        let mut server = state.lock().unwrap();
        if server.ending {
            return;
        }
        server.ending = true;
        if let Some(mut input) = server.input.take() {
            let _ = input.write_all(b"desligar\n");
        }
    }
    hint(app, "Primorion: desligando");
    page(app, "desligando");
    show(app);
    let app = app.clone();
    thread::spawn(move || {
        let began = Instant::now();
        // The server stays in the state meanwhile, so that “Fechar agora” can still end it.
        while began.elapsed() < PATIENCE {
            let over = app.state::<State>().lock().unwrap().child.as_mut().is_none_or(|child| !matches!(child.try_wait(), Ok(None)));
            if over {
                break;
            }
            thread::sleep(Duration::from_millis(100));
        }
        end_now(&app);
    });
}
/// What was in progress asks to be checked at the next opening, as after a power cut.
fn end_now(app: &AppHandle) {
    let mut child = {
        let state = app.state::<State>();
        let mut server = state.lock().unwrap();
        server.ending = true;
        server.input = None;
        server.child.take()
    };
    if let Some(child) = child.as_mut() {
        let _ = child.kill();
        let _ = child.wait();
    }
    let (update, again) = {
        let state = app.state::<State>();
        let mut server = state.lock().unwrap();
        (server.update.take(), server.again)
    };
    if let Some(installer) = update {
        // The progress appears in a window of the Primorion. If it cannot, the installer shows its own, without questions.
        if !atualizar::start(&installer, again) {
            let _ = Command::new(installer).args(if again { &["/P", "/R", "/UPDATE"][..] } else { &["/P", "/UPDATE"][..] }).spawn();
        }
    }
    app.exit(0);
}

// --- The tray ---

fn news(app: &AppHandle, version: &str) {
    let Some(news) = app.try_state::<News>() else { return };
    let mut shown = news.shown.lock().unwrap();
    let _ = news.item.set_text(format!("Atualizar para a {version}"));
    if version.is_empty() == *shown {
        let done = if *shown { news.menu.remove(&news.item) } else { news.menu.prepend(&news.item) };
        if done.is_ok() {
            *shown = !*shown;
        }
    }
}

/// The window beside the clock is drawn again: by the program while there is no server, and by the server after it answers.
fn renew_panel(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(PANEL) {
        let seen = window.is_visible().unwrap_or(false);
        let _ = window.destroy();
        // Whoever has it open keeps it open, now with everything in it.
        if seen {
            let app = app.clone();
            thread::spawn(move || {
                thread::sleep(Duration::from_millis(200));
                later(&app, |app| {
                    app.state::<PanelState>().lock().unwrap().wanted = true;
                    prepare_panel(app);
                });
            });
        }
    }
}
/// The menu of Windows is only for a computer where our window could not be made.
fn menu_of_windows(app: &AppHandle, on: bool) {
    if !cfg!(windows) {
        return;
    }
    if let (Some(tray), Some(news)) = (app.tray_by_id(TRAY), app.try_state::<News>()) {
        let _ = tray.set_menu(if on { Some(news.menu.clone()) } else { None });
    }
}
fn put_away(app: &AppHandle) {
    app.state::<PanelState>().lock().unwrap().wanted = false;
    if let Some(window) = app.get_webview_window(PANEL) {
        let _ = window.hide();
    }
}
/// Where the window goes: beside the icon, inside the screen and out of the bar of Windows, wherever the bar is. In pixels of the screen.
fn beside(at: (f64, f64), size: (f64, f64), area: (f64, f64, f64, f64), gap: f64) -> (f64, f64) {
    let (left, top, right, bottom) = area;
    let x = (at.0 - size.0 / 2.0).min(right - size.0 - gap).max(left + gap);
    let y = if at.1 > (top + bottom) / 2.0 { at.1.min(bottom) - size.1 - gap } else { at.1.max(top) + gap };
    (x, y.min(bottom - size.1 - gap).max(top + gap))
}
fn place(app: &AppHandle) {
    let (at, height, wanted) = {
        let state = app.state::<PanelState>();
        let panel = state.lock().unwrap();
        (panel.at, panel.height, panel.wanted)
    };
    let Some(window) = app.get_webview_window(PANEL).filter(|_| wanted) else { return };
    let monitors = window.available_monitors().unwrap_or_default();
    let inside = |m: &&tauri::Monitor| {
        let (p, s) = (m.position(), m.size());
        at.x >= p.x as f64 && at.x < p.x as f64 + s.width as f64 && at.y >= p.y as f64 && at.y < p.y as f64 + s.height as f64
    };
    if let Some(screen) = monitors.iter().find(inside).or(monitors.first()) {
        let (scale, area) = (screen.scale_factor(), screen.work_area());
        let size = (PANEL_WIDTH * scale, height * scale);
        let (x0, y0) = (area.position.x as f64, area.position.y as f64);
        let (x, y) = beside((at.x, at.y), size, (x0, y0, x0 + area.size.width as f64, y0 + area.size.height as f64), 8.0 * scale);
        let _ = window.set_position(tauri::PhysicalPosition::new(x.round() as i32, y.round() as i32));
        let _ = window.set_size(tauri::PhysicalSize::new(size.0.round() as u32, size.1.round() as u32));
    }
    if !window.is_visible().unwrap_or(false) {
        let _ = window.show();
        let _ = window.set_focus();
    }
}
/// Asked for with the right button. The page reads again what is happening while the window is already there.
fn panel(app: &AppHandle, at: tauri::PhysicalPosition<f64>) {
    {
        let state = app.state::<PanelState>();
        let mut panel = state.lock().unwrap();
        panel.at = at;
        panel.wanted = true;
    }
    if app.get_webview_window(PANEL).is_some() {
        tell_panel(app);
        place(app);
    } else {
        prepare_panel(app);
    }
}
fn tell_panel(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(PANEL) {
        let _ = window.eval(format!("dispatchEvent(new CustomEvent('primorion-bandeja', {{ detail: {{ junto: {} }} }}))", app.autolaunch().is_enabled().unwrap_or(false)));
    }
}
/// Built outside the main thread, as the one of the installer. It starts when the mouse arrives at the icon, so that it is ready at the click.
fn prepare_panel(app: &AppHandle) {
    if app.get_webview_window(PANEL).is_some() || std::mem::replace(&mut app.state::<PanelState>().lock().unwrap().building, true) {
        return;
    }
    let (app, address) = (app.clone(), entrance(app));
    thread::spawn(move || {
        let (origin, inside) = (address.as_ref().map(Url::origin), app.clone());
        let page = match address {
            Some(mut url) => {
                url.set_fragment(Some("/bandeja"));
                WebviewUrl::External(url)
            }
            // The server has not answered yet, or did not open: a page of the program, with what can be done without it.
            None => WebviewUrl::App(format!("bandeja.html#{}", look()).into()),
        };
        let built = WebviewWindowBuilder::new(&app, PANEL, page)
            .title("Primorion")
            .inner_size(PANEL_WIDTH, 240.0)
            .resizable(false)
            .decorations(false)
            // Windows 10 paints the place of the shadow white around a window that cannot be resized. The page draws its own line.
            .shadow(false)
            .skip_taskbar(true)
            .always_on_top(true)
            .visible(false)
            .background_color(behind())
            .on_navigation(move |url| origin.as_ref().map_or_else(|| is_local_page(url), |o| url.origin() == *o))
            .on_document_title_changed(|window, title| {
                if let Some(height) = title.strip_prefix("bandeja ").and_then(|h| h.parse().ok()) {
                    later(window.app_handle(), move |app| measured(app, height));
                }
            })
            .on_new_window(move |url, _| {
                if url.host_str() == Some(ACTIONS) {
                    let what = url.path().to_owned();
                    later(&inside, move |app| from_panel(app, &what));
                }
                NewWindowResponse::Deny
            })
            .build();
        app.state::<PanelState>().lock().unwrap().building = false;
        if built.is_err() {
            later(&app, |app| menu_of_windows(app, true));
        }
    });
}
/// The page is drawn, and this is the height that it needs.
fn measured(app: &AppHandle, height: u16) {
    app.state::<PanelState>().lock().unwrap().height = f64::from(height.clamp(120, 700));
    if app.get_webview_window(PANEL).is_some_and(|w| !w.is_visible().unwrap_or(false)) {
        tell_panel(app);
    }
    place(app);
}
/// What the window beside the clock asks. Only these words are known.
fn from_panel(app: &AppHandle, what: &str) {
    match what {
        "/bandeja/fechar" => put_away(app),
        "/bandeja/junto" => {
            choose(app, "junto");
            tell_panel(app);
        }
        "/bandeja/abrir" | "/bandeja/navegador" | "/bandeja/desligar" => {
            put_away(app);
            choose(app, &what["/bandeja/".len()..]);
        }
        _ => {
            if let Some(way) = what.strip_prefix("/bandeja/ir/") {
                put_away(app);
                go_to(app, way);
            }
        }
    }
}
fn choose(app: &AppHandle, what: &str) {
    match what {
        // The notice with the buttons is on every screen of the Primorion.
        "abrir" | "versao" => open(app),
        "navegador" => {
            if let Some(url) = entrance(app) {
                open_outside(app, &url);
            }
        }
        "junto" => {
            let auto = app.autolaunch();
            let on = auto.is_enabled().unwrap_or(false);
            let _ = if on { auto.disable() } else { auto.enable() };
            if let Some(item) = app.try_state::<Along>() {
                let _ = item.0.set_checked(auto.is_enabled().unwrap_or(false));
            }
        }
        "desligar" => end_calmly(app),
        "agentes" => {
            let state = app.state::<State>();
            let mut server = state.lock().unwrap();
            let order: &[u8] = if server.stopped { b"religar\n" } else { b"parar\n" };
            if let Some(input) = server.input.as_mut() {
                let _ = input.write_all(order);
            }
        }
        _ => {}
    }
}

fn tray(app: &AppHandle) -> tauri::Result<()> {
    let item = |id: &str, text: &str| MenuItem::with_id(app, id, text, true, None::<&str>);
    let along = CheckMenuItem::with_id(app, "junto", "Iniciar com o Windows", true, app.autolaunch().is_enabled().unwrap_or(false), None::<&str>)?;
    let agents = MenuItem::with_id(app, "agentes", "Parar os agentes", false, None::<&str>)?;
    app.manage(Agents(agents.clone()));
    app.manage(Along(along.clone()));
    let line = || PredefinedMenuItem::separator(app);
    let menu = Menu::with_items(
        app,
        &[&item("abrir", "Abrir o Primorion")?, &item("navegador", "Abrir no navegador")?, &line()?, &along, &line()?, &agents, &item("desligar", "Encerrar o Primorion")?],
    )?;
    app.manage(News { menu: menu.clone(), item: item("versao", "Atualizar")?, shown: Mutex::new(false) });
    let mut icon = TrayIconBuilder::with_id(TRAY)
        .menu(&menu)
        .show_menu_on_left_click(false)
        .tooltip("Primorion")
        .on_menu_event(|app, event| choose(app, event.id.as_ref()))
        .on_tray_icon_event(|tray, event| {
            let app = tray.app_handle();
            let ours = cfg!(windows) && {
                let state = app.state::<State>();
                let server = state.lock().unwrap();
                !server.ending
            };
            match event {
                TrayIconEvent::DoubleClick { button: MouseButton::Left, .. } => {
                    CLICKS.fetch_add(1, Ordering::SeqCst);
                    app.state::<PanelState>().lock().unwrap().opened = Some(Instant::now());
                    put_away(app);
                    open(app);
                }
                // One click waits to know whether a second one comes. The end of the second also arrives as a click, and is ignored.
                TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, position, .. } if ours => {
                    if app.state::<PanelState>().lock().unwrap().opened.is_some_and(|t| t.elapsed() < TWICE * 2) {
                        return;
                    }
                    let (app, mine) = (app.clone(), CLICKS.fetch_add(1, Ordering::SeqCst) + 1);
                    thread::spawn(move || {
                        thread::sleep(TWICE);
                        if CLICKS.load(Ordering::SeqCst) == mine {
                            later(&app, move |app| panel(app, position));
                        }
                    });
                }
                TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } => open(app),
                TrayIconEvent::Click { button: MouseButton::Right, button_state: MouseButtonState::Up, position, .. } if ours => panel(app, position),
                TrayIconEvent::Enter { .. } if ours => prepare_panel(app),
                _ => {}
            }
        });
    if let Some(image) = app.default_window_icon() {
        icon = icon.icon(image.clone());
    }
    icon.build(app)?;
    menu_of_windows(app, false);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::beside;

    #[test]
    fn the_window_stays_inside_the_screen_and_out_of_the_bar() {
        let area = (0.0, 0.0, 1920.0, 1040.0);
        // The usual one: the bar below and the icon near the corner.
        assert_eq!(beside((1850.0, 1060.0), (316.0, 330.0), area, 8.0), (1596.0, 702.0));
        // In the box of hidden icons, above the bar.
        assert_eq!(beside((1500.0, 980.0), (316.0, 330.0), area, 8.0), (1342.0, 642.0));
        // The bar above.
        assert_eq!(beside((1850.0, 20.0), (316.0, 330.0), (0.0, 40.0, 1920.0, 1080.0), 8.0), (1596.0, 48.0));
        // The second screen, at the left of the first, with the bar at its side.
        assert_eq!(beside((-1900.0, 1000.0), (316.0, 330.0), (-1860.0, 0.0, 0.0, 1080.0), 8.0), (-1852.0, 662.0));
    }
}
