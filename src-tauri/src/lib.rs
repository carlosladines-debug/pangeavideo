use serde::{Deserialize, Serialize};
use tauri::{
    menu::{MenuBuilder, MenuItemBuilder, PredefinedMenuItem, SubmenuBuilder},
    Emitter,
};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

static SESSION_COUNTER: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemCapabilities {
    pub ffmpeg_available: bool,
    pub ffmpeg_path: Option<String>,
    pub ffmpeg_version: Option<String>,
    pub platform: String,
    pub arch: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TranscodeOptions {
    pub session_id: String,
    pub output_name: String,
    pub format: String,
    pub width: u32,
    pub height: u32,
    pub bitrate: u32,
    #[serde(default)]
    pub ai_upscale: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TranscodeResult {
    pub output_path: String,
    pub size_bytes: u64,
}

/// Resolves the FFmpeg executable across env override, bundled sidecar, PATH,
/// and standard macOS/Linux/Windows installation directories.
pub fn resolve_ffmpeg_path() -> Option<PathBuf> {
    let mut candidates: Vec<PathBuf> = Vec::new();

    if let Ok(env_path) = std::env::var("PANGEA_FFMPEG_PATH") {
        if !env_path.trim().is_empty() {
            candidates.push(PathBuf::from(env_path));
        }
    }

    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            candidates.push(dir.join(if cfg!(windows) { "ffmpeg.exe" } else { "ffmpeg" }));
        }
    }

    if cfg!(windows) {
        candidates.push(PathBuf::from("ffmpeg.exe"));
        candidates.push(PathBuf::from(r"C:\ffmpeg\bin\ffmpeg.exe"));
        candidates.push(PathBuf::from(r"C:\Program Files\ffmpeg\bin\ffmpeg.exe"));
        if let Ok(local_app) = std::env::var("LOCALAPPDATA") {
            let base = PathBuf::from(local_app);
            candidates.push(base.join(r"Microsoft\WinGet\Links\ffmpeg.exe"));
            candidates.push(base.join(r"PangeaVideoStudio\bin\ffmpeg.exe"));
        }
    } else {
        candidates.push(PathBuf::from("ffmpeg"));
        candidates.push(PathBuf::from("/opt/homebrew/bin/ffmpeg"));
        candidates.push(PathBuf::from("/usr/local/bin/ffmpeg"));
        candidates.push(PathBuf::from("/usr/bin/ffmpeg"));
    }

    for candidate in candidates {
        if let Ok(output) = Command::new(&candidate).arg("-version").output() {
            if output.status.success() {
                return Some(candidate);
            }
        }
    }
    None
}

fn read_ffmpeg_version(path: &Path) -> Option<String> {
    let output = Command::new(path).arg("-version").output().ok()?;
    if !output.status.success() {
        return None;
    }
    let stdout = String::from_utf8_lossy(&output.stdout);
    stdout.lines().next().map(|line| line.trim().to_string())
}

pub fn sanitize_filename(raw: &str) -> String {
    let mut result = String::with_capacity(raw.len());
    let mut prev_underscore = false;
    for c in raw.chars() {
        if c.is_ascii_alphanumeric() || c == '-' || c == ' ' {
            result.push(c);
            prev_underscore = false;
        } else if !prev_underscore {
            result.push('_');
            prev_underscore = true;
        }
    }
    let trimmed = result.trim_matches(|c: char| c == ' ' || c == '_' || c == '.');
    if trimmed.is_empty() {
        "pangea-export".to_string()
    } else {
        trimmed.chars().take(80).collect()
    }
}

fn validate_session_id(session_id: &str) -> Result<(), String> {
    if session_id.is_empty()
        || session_id.len() > 80
        || !session_id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-')
    {
        return Err("ID de sesión de exportación inválido".to_string());
    }
    Ok(())
}

fn session_temp_path(session_id: &str) -> Result<PathBuf, String> {
    validate_session_id(session_id)?;
    Ok(std::env::temp_dir().join(format!("pangea_export_{session_id}.tmp")))
}

fn resolve_output_dir() -> PathBuf {
    let home = std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(PathBuf::from);

    if let Some(home_dir) = home {
        let downloads = home_dir.join("Downloads");
        if downloads.is_dir() {
            return downloads;
        }
        return home_dir;
    }
    std::env::temp_dir()
}

fn unique_output_path(dir: &Path, base_name: &str, ext: &str) -> PathBuf {
    let safe_base = sanitize_filename(base_name);
    let initial = dir.join(format!("{safe_base}.{ext}"));
    if !initial.exists() {
        return initial;
    }
    for idx in 2..10_000 {
        let candidate = dir.join(format!("{safe_base}_{idx}.{ext}"));
        if !candidate.exists() {
            return candidate;
        }
    }
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    dir.join(format!("{safe_base}_{ts}.{ext}"))
}

pub fn build_ffmpeg_args(
    input: &Path,
    output: &Path,
    format: &str,
    width: u32,
    height: u32,
    bitrate: u32,
    ai_upscale: bool,
) -> Result<Vec<String>, String> {
    let even_w = width.max(2) & !1;
    let even_h = height.max(2) & !1;
    let clamped_bitrate = bitrate.clamp(500_000, 80_000_000);
    let bitrate_arg = format!("{clamped_bitrate}");

    // High-precision Lanczos + subtle detail preservation when AI upscaling is active
    let video_filter = if ai_upscale {
        format!(
            "scale={even_w}:{even_h}:flags=lanczos+accurate_rnd+full_chroma_int,unsharp=5:5:0.40:3:3:0.12"
        )
    } else {
        format!("scale={even_w}:{even_h}:flags=lanczos")
    };

    let mut args = vec![
        "-y".to_string(),
        "-i".to_string(),
        input.to_string_lossy().into_owned(),
    ];

    match format {
        "mp4" => {
            args.extend([
                "-vf".to_string(),
                video_filter,
                "-c:v".to_string(),
                "libx264".to_string(),
                "-preset".to_string(),
                if ai_upscale { "slow" } else { "medium" }.to_string(),
                "-pix_fmt".to_string(),
                "yuv420p".to_string(),
                "-b:v".to_string(),
                bitrate_arg,
                "-c:a".to_string(),
                "aac".to_string(),
                "-b:a".to_string(),
                "192k".to_string(),
                "-movflags".to_string(),
                "+faststart".to_string(),
            ]);
        }
        "mov" => {
            args.extend([
                "-vf".to_string(),
                video_filter,
                "-c:v".to_string(),
                "libx264".to_string(),
                "-preset".to_string(),
                if ai_upscale { "slow" } else { "medium" }.to_string(),
                "-pix_fmt".to_string(),
                "yuv420p".to_string(),
                "-b:v".to_string(),
                bitrate_arg,
                "-c:a".to_string(),
                "aac".to_string(),
                "-b:a".to_string(),
                "192k".to_string(),
            ]);
        }
        "webm" => {
            args.extend([
                "-vf".to_string(),
                video_filter,
                "-c:v".to_string(),
                "libvpx-vp9".to_string(),
                "-b:v".to_string(),
                bitrate_arg,
                "-c:a".to_string(),
                "libopus".to_string(),
                "-b:a".to_string(),
                "128k".to_string(),
            ]);
        }
        "gif" => {
            let gif_w = even_w.min(960);
            let filter = format!(
                "fps=15,scale={gif_w}:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse"
            );
            args.extend(["-vf".to_string(), filter, "-loop".to_string(), "0".to_string()]);
        }
        other => {
            return Err(format!("Formato de exportación no soportado: {other}"));
        }
    }

    args.push(output.to_string_lossy().into_owned());
    Ok(args)
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StartupDependencyReport {
    pub ffmpeg_available: bool,
    pub ffmpeg_path: Option<String>,
    pub ffmpeg_version: Option<String>,
    pub platform: String,
    pub can_auto_install: bool,
    pub install_method: String,
    pub install_command_label: String,
}

fn resolve_package_manager() -> Option<(String, PathBuf)> {
    if cfg!(target_os = "macos") {
        for p in ["/opt/homebrew/bin/brew", "/usr/local/bin/brew"] {
            let path = PathBuf::from(p);
            if path.is_file() {
                return Some(("Homebrew".to_string(), path));
            }
        }
    } else if cfg!(windows) {
        if let Ok(out) = Command::new("winget").arg("--version").output() {
            if out.status.success() {
                return Some(("winget".to_string(), PathBuf::from("winget")));
            }
        }
    }
    None
}

#[tauri::command]
fn check_startup_dependencies() -> StartupDependencyReport {
    let ffmpeg = resolve_ffmpeg_path();
    let ffmpeg_version = ffmpeg.as_deref().and_then(read_ffmpeg_version);
    let pkg = resolve_package_manager();
    let install_command_label = if cfg!(target_os = "macos") {
        "brew install ffmpeg".to_string()
    } else if cfg!(windows) {
        "winget install --id Gyan.FFmpeg -e".to_string()
    } else {
        "Instalar ffmpeg desde el gestor de paquetes".to_string()
    };

    StartupDependencyReport {
        ffmpeg_available: ffmpeg.is_some(),
        ffmpeg_path: ffmpeg.map(|p| p.to_string_lossy().into_owned()),
        ffmpeg_version,
        platform: std::env::consts::OS.to_string(),
        can_auto_install: pkg.is_some(),
        install_method: pkg.map(|(name, _)| name).unwrap_or_else(|| "manual".to_string()),
        install_command_label,
    }
}

#[tauri::command]
async fn install_ffmpeg_dependency() -> Result<StartupDependencyReport, String> {
    if resolve_ffmpeg_path().is_some() {
        return Ok(check_startup_dependencies());
    }

    let Some((method, bin)) = resolve_package_manager() else {
        return Err(if cfg!(target_os = "macos") {
            "No se encontró Homebrew en tu Mac. Instala Homebrew desde brew.sh y luego ejecuta: brew install ffmpeg".to_string()
        } else {
            "No se encontró winget en Windows. Descarga FFmpeg desde gyan.dev/ffmpeg/builds y agrégalo al PATH.".to_string()
        });
    };

    let output = tauri::async_runtime::spawn_blocking(move || {
        if cfg!(target_os = "macos") {
            Command::new(&bin).args(["install", "ffmpeg"]).output()
        } else {
            Command::new(&bin)
                .args([
                    "install",
                    "--id",
                    "Gyan.FFmpeg",
                    "-e",
                    "--accept-package-agreements",
                    "--accept-source-agreements",
                ])
                .output()
        }
    })
    .await
    .map_err(|e| format!("No se pudo iniciar la instalación: {e}"))?
    .map_err(|e| format!("Error ejecutando {method}: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let stdout = String::from_utf8_lossy(&output.stdout);
        let detail = if !stderr.trim().is_empty() { stderr } else { stdout };
        return Err(format!(
            "La instalación con {method} no se completó: {}",
            detail.lines().rev().take(3).collect::<Vec<_>>().join(" | ")
        ));
    }

    let report = check_startup_dependencies();
    if !report.ffmpeg_available {
        return Err("FFmpeg terminó de instalarse, pero reinicia la app para actualizar las rutas del sistema.".to_string());
    }
    Ok(report)
}

#[tauri::command]
fn ffmpeg_available() -> bool {
    resolve_ffmpeg_path().is_some()
}

#[tauri::command]
fn get_system_capabilities() -> SystemCapabilities {
    let ffmpeg = resolve_ffmpeg_path();
    let version = ffmpeg.as_deref().and_then(read_ffmpeg_version);
    SystemCapabilities {
        ffmpeg_available: ffmpeg.is_some(),
        ffmpeg_path: ffmpeg.map(|p| p.to_string_lossy().into_owned()),
        ffmpeg_version: version,
        platform: std::env::consts::OS.to_string(),
        arch: std::env::consts::ARCH.to_string(),
    }
}

#[tauri::command]
fn begin_export_session(source_ext: String) -> Result<String, String> {
    let safe_ext = sanitize_filename(&source_ext);
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let seq = SESSION_COUNTER.fetch_add(1, Ordering::Relaxed);
    let session_id = format!("{ts}_{seq}_{safe_ext}");
    let path = session_temp_path(&session_id)?;
    fs::File::create(&path).map_err(|e| format!("No se pudo crear archivo temporal: {e}"))?;
    Ok(session_id)
}

#[tauri::command]
fn append_export_chunk(session_id: String, chunk: Vec<u8>) -> Result<(), String> {
    let path = session_temp_path(&session_id)?;
    let mut file = OpenOptions::new()
        .append(true)
        .open(&path)
        .map_err(|e| format!("No se pudo abrir archivo temporal: {e}"))?;
    file.write_all(&chunk)
        .map_err(|e| format!("No se pudo escribir chunk de exportación: {e}"))?;
    Ok(())
}

#[tauri::command]
fn cancel_export_session(session_id: String) -> Result<(), String> {
    let path = session_temp_path(&session_id)?;
    if path.exists() {
        let _ = fs::remove_file(path);
    }
    Ok(())
}

#[tauri::command]
fn transcode_export_session(options: TranscodeOptions) -> Result<TranscodeResult, String> {
    let input_path = session_temp_path(&options.session_id)?;
    if !input_path.exists() {
        return Err("No existe el archivo temporal de la sesión".to_string());
    }

    let ffmpeg = resolve_ffmpeg_path().ok_or_else(|| {
        let _ = fs::remove_file(&input_path);
        "FFmpeg no está disponible en este equipo".to_string()
    })?;

    let ext = match options.format.as_str() {
        "mp4" | "mov" | "webm" | "gif" => options.format.as_str(),
        other => {
            let _ = fs::remove_file(&input_path);
            return Err(format!("Formato inválido: {other}"));
        }
    };

    let output_dir = resolve_output_dir();
    let output_path = unique_output_path(&output_dir, &options.output_name, ext);

    let args = match build_ffmpeg_args(
        &input_path,
        &output_path,
        ext,
        options.width,
        options.height,
        options.bitrate,
        options.ai_upscale,
    ) {
        Ok(a) => a,
        Err(err) => {
            let _ = fs::remove_file(&input_path);
            return Err(err);
        }
    };

    let output = Command::new(&ffmpeg)
        .args(&args)
        .output()
        .map_err(|e| {
            let _ = fs::remove_file(&input_path);
            format!("Error al ejecutar FFmpeg: {e}")
        })?;

    let _ = fs::remove_file(&input_path);

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        let tail: String = stderr.lines().rev().take(6).collect::<Vec<_>>().into_iter().rev().collect::<Vec<_>>().join(" | ");
        return Err(format!("FFmpeg falló al codificar: {tail}"));
    }

    let size_bytes = fs::metadata(&output_path).map(|m| m.len()).unwrap_or(0);
    Ok(TranscodeResult {
        output_path: output_path.to_string_lossy().into_owned(),
        size_bytes,
    })
}

#[tauri::command]
async fn transcode_proxy_session(session_id: String, max_dim: Option<u32>) -> Result<tauri::ipc::Response, String> {
    let input_path = session_temp_path(&session_id)?;
    if !input_path.exists() {
        return Err("No existe el archivo temporal de la sesión".to_string());
    }
    let ffmpeg = resolve_ffmpeg_path().ok_or_else(|| {
        let _ = fs::remove_file(&input_path);
        "FFmpeg no está disponible en este equipo".to_string()
    })?;

    let dim = max_dim.unwrap_or(720).clamp(360, 1080);
    let output_path = std::env::temp_dir().join(format!("pangea_proxy_{}.mp4", session_id));
    let scale_filter = format!(
        "scale=w={dim}:h={dim}:force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2"
    );
    let in_str = input_path.to_string_lossy().into_owned();
    let out_str = output_path.to_string_lossy().into_owned();

    let res = tauri::async_runtime::spawn_blocking(move || {
        let output = Command::new(&ffmpeg)
            .args([
                "-y",
                "-i",
                &in_str,
                "-vf",
                &scale_filter,
                "-an",
                "-c:v",
                "libx264",
                "-preset",
                "ultrafast",
                "-tune",
                "zerolatency",
                "-g",
                "1",
                "-bf",
                "0",
                "-crf",
                "24",
                "-pix_fmt",
                "yuv420p",
                "-movflags",
                "+faststart",
                &out_str,
            ])
            .output();
        let _ = fs::remove_file(&input_path);
        let output = output.map_err(|e| format!("Error al ejecutar FFmpeg: {e}"))?;
        if !output.status.success() {
            let _ = fs::remove_file(&output_path);
            let stderr = String::from_utf8_lossy(&output.stderr);
            let tail: String = stderr
                .lines()
                .rev()
                .take(4)
                .collect::<Vec<_>>()
                .into_iter()
                .rev()
                .collect::<Vec<_>>()
                .join(" | ");
            return Err(format!("FFmpeg falló al generar proxy: {tail}"));
        }
        let bytes = fs::read(&output_path).map_err(|e| format!("Error al leer proxy: {e}"))?;
        let _ = fs::remove_file(&output_path);
        Ok(bytes)
    })
    .await
    .map_err(|e| format!("Error de tarea proxy: {e}"))??;

    Ok(tauri::ipc::Response::new(res))
}

#[tauri::command]
fn restart_app(app: tauri::AppHandle) {
    app.restart();
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let new_proj = MenuItemBuilder::with_id("menu_new_project", "Nuevo proyecto").accelerator("CmdOrCtrl+N").build(app)?;
            let import_media = MenuItemBuilder::with_id("menu_import_media", "Importar medios…").accelerator("CmdOrCtrl+I").build(app)?;
            let open_pangea = MenuItemBuilder::with_id("menu_open_pangea", "Abrir proyecto (.pangea)…").accelerator("CmdOrCtrl+O").build(app)?;
            let save_pangea = MenuItemBuilder::with_id("menu_save_pangea", "Guardar proyecto (.pangea)").accelerator("CmdOrCtrl+S").build(app)?;
            let export_vid = MenuItemBuilder::with_id("menu_export", "Exportar video…").accelerator("CmdOrCtrl+E").build(app)?;

            let file_menu = SubmenuBuilder::new(app, "Archivo")
                .item(&new_proj)
                .item(&import_media)
                .separator()
                .item(&open_pangea)
                .item(&save_pangea)
                .separator()
                .item(&export_vid)
                .build()?;

            let undo_item = MenuItemBuilder::with_id("menu_undo", "Deshacer").build(app)?;
            let redo_item = MenuItemBuilder::with_id("menu_redo", "Rehacer").build(app)?;
            let split_item = MenuItemBuilder::with_id("menu_split", "Dividir clip en cabezal").build(app)?;
            let dup_item = MenuItemBuilder::with_id("menu_duplicate", "Duplicar clip").build(app)?;
            let del_item = MenuItemBuilder::with_id("menu_delete", "Eliminar clip").build(app)?;

            let edit_menu = SubmenuBuilder::new(app, "Edición")
                .item(&undo_item)
                .item(&redo_item)
                .separator()
                .item(&split_item)
                .item(&dup_item)
                .item(&del_item)
                .build()?;

            let tl_master = MenuItemBuilder::with_id("menu_tl_master", "Línea de tiempo Master").build(app)?;
            let tl_kf = MenuItemBuilder::with_id("menu_tl_keyframes", "Editor de Keyframes y Curvas").build(app)?;
            let zoom_in = MenuItemBuilder::with_id("menu_zoom_in", "Acercar zoom").build(app)?;
            let zoom_out = MenuItemBuilder::with_id("menu_zoom_out", "Alejar zoom").build(app)?;

            let timeline_menu = SubmenuBuilder::new(app, "Línea de tiempo")
                .item(&tl_master)
                .item(&tl_kf)
                .separator()
                .item(&zoom_in)
                .item(&zoom_out)
                .build()?;

            let asp_16_9 = MenuItemBuilder::with_id("menu_aspect_16_9", "Horizontal 16:9").build(app)?;
            let asp_9_16 = MenuItemBuilder::with_id("menu_aspect_9_16", "Vertical 9:16 (Reel)").build(app)?;
            let asp_1_1 = MenuItemBuilder::with_id("menu_aspect_1_1", "Cuadrado 1:1").build(app)?;
            let guides_item = MenuItemBuilder::with_id("menu_guides", "Alternar guías seguras").build(app)?;

            let view_menu = SubmenuBuilder::new(app, "Vista")
                .item(&asp_16_9)
                .item(&asp_9_16)
                .item(&asp_1_1)
                .separator()
                .item(&guides_item)
                .build()?;

            let shortcuts_item = MenuItemBuilder::with_id("menu_shortcuts", "Atajos de teclado").build(app)?;
            let whats_new_item = MenuItemBuilder::with_id("menu_whats_new", "Novedades v2.0.0").build(app)?;

            let help_menu = SubmenuBuilder::new(app, "Ayuda")
                .item(&shortcuts_item)
                .item(&whats_new_item)
                .build()?;

            let mut menu_builder = MenuBuilder::new(app);
            #[cfg(target_os = "macos")]
            {
                let app_menu = SubmenuBuilder::new(app, "Pangea Video Studio")
                    .item(&PredefinedMenuItem::about(app, Some("Acerca de Pangea Video Studio"), None)?)
                    .separator()
                    .item(&PredefinedMenuItem::services(app, None)?)
                    .separator()
                    .item(&PredefinedMenuItem::hide(app, None)?)
                    .item(&PredefinedMenuItem::hide_others(app, None)?)
                    .item(&PredefinedMenuItem::show_all(app, None)?)
                    .separator()
                    .item(&PredefinedMenuItem::quit(app, Some("Salir"))?)
                    .build()?;
                menu_builder = menu_builder.item(&app_menu);
            }

            let menu = menu_builder
                .item(&file_menu)
                .item(&edit_menu)
                .item(&timeline_menu)
                .item(&view_menu)
                .item(&help_menu)
                .build()?;

            app.set_menu(menu)?;
            app.on_menu_event(|app_handle, event| {
                let _ = app_handle.emit("pangea-menu", event.id().as_ref());
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            ffmpeg_available,
            check_startup_dependencies,
            install_ffmpeg_dependency,
            restart_app,
            get_system_capabilities,
            begin_export_session,
            append_export_chunk,
            transcode_export_session,
            transcode_proxy_session,
            cancel_export_session
        ])
        .run(tauri::generate_context!())
        .expect("error while running Pangea Video Studio");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitizes_unsafe_filenames() {
        assert_eq!(sanitize_filename("../mi video:final?.mp4"), "mi video_final_mp4");
        assert_eq!(sanitize_filename("   ...  "), "pangea-export");
        assert_eq!(sanitize_filename("clip-01_edit"), "clip-01_edit");
    }

    #[test]
    fn rejects_path_traversal_session_ids() {
        assert!(validate_session_id("1234_1_webm").is_ok());
        assert!(validate_session_id("../evil").is_err());
        assert!(validate_session_id("foo/bar").is_err());
        assert!(validate_session_id("").is_err());
    }

    #[test]
    fn builds_valid_ffmpeg_args_for_all_formats() {
        let input = PathBuf::from("/tmp/in.webm");
        let output = PathBuf::from("/tmp/out.mp4");

        let mp4 = build_ffmpeg_args(&input, &output, "mp4", 1921, 1081, 12_000_000, false).unwrap();
        assert!(mp4.contains(&"libx264".to_string()));
        assert!(mp4.contains(&"scale=1920:1080:flags=lanczos".to_string()));
        assert!(mp4.contains(&"+faststart".to_string()));

        let mp4_sr = build_ffmpeg_args(&input, &output, "mp4", 3840, 2160, 26_000_000, true).unwrap();
        assert!(mp4_sr.iter().any(|a| a.contains("accurate_rnd") && a.contains("unsharp")));
        assert!(mp4_sr.contains(&"slow".to_string()));

        let mov = build_ffmpeg_args(&input, &PathBuf::from("/tmp/out.mov"), "mov", 1280, 720, 6_000_000, false).unwrap();
        assert!(mov.contains(&"libx264".to_string()));

        let webm = build_ffmpeg_args(&input, &PathBuf::from("/tmp/out.webm"), "webm", 1280, 720, 3_000_000, false).unwrap();
        assert!(webm.contains(&"libvpx-vp9".to_string()));

        let gif = build_ffmpeg_args(&input, &PathBuf::from("/tmp/out.gif"), "gif", 1920, 1080, 6_000_000, false).unwrap();
        assert!(gif.iter().any(|a| a.contains("palettegen") && a.contains("scale=960:-1")));

        assert!(build_ffmpeg_args(&input, &output, "avi", 1280, 720, 3_000_000, false).is_err());
    }

    #[test]
    fn end_to_end_ffmpeg_transcode_when_installed() {
        let Some(ffmpeg) = resolve_ffmpeg_path() else {
            return; // Skip if CI environment lacks FFmpeg
        };
        let work_dir = std::env::temp_dir().join("pangea_rust_test_transcode");
        let _ = fs::create_dir_all(&work_dir);
        let src = work_dir.join("synthetic.webm");
        let dst_mp4 = work_dir.join("PS_4k_151226.mp4");
        let dst_gif = work_dir.join("PS_GIF_151226.gif");

        let gen = Command::new(&ffmpeg)
            .args([
                "-y",
                "-f",
                "lavfi",
                "-i",
                "testsrc=duration=0.4:size=320x180:rate=15",
                "-c:v",
                "libvpx",
                src.to_str().unwrap(),
            ])
            .output()
            .expect("ffmpeg synthetic source failed");
        assert!(gen.status.success(), "Failed generating synthetic WebM");

        let mp4_args = build_ffmpeg_args(&src, &dst_mp4, "mp4", 640, 360, 4_000_000, true).unwrap();
        let mp4_out = Command::new(&ffmpeg).args(&mp4_args).output().unwrap();
        assert!(mp4_out.status.success(), "MP4 upscale transcode failed: {}", String::from_utf8_lossy(&mp4_out.stderr));
        assert!(fs::metadata(&dst_mp4).unwrap().len() > 0);

        let gif_args = build_ffmpeg_args(&src, &dst_gif, "gif", 320, 180, 2_000_000, false).unwrap();
        let gif_out = Command::new(&ffmpeg).args(&gif_args).output().unwrap();
        assert!(gif_out.status.success(), "GIF transcode failed: {}", String::from_utf8_lossy(&gif_out.stderr));
        assert!(fs::metadata(&dst_gif).unwrap().len() > 0);

        let _ = fs::remove_dir_all(&work_dir);
    }
}
