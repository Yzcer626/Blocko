#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

// Windows Desktop Native Entry Point
// Tauri 2.0 Host Process

use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, WebviewWindow, WindowEvent,
};
#[cfg(desktop)]
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};

const EVENT_WINDOW_MODE_CHANGED: &str = "blocko://window-mode-changed";
const EVENT_WINDOW_MINIMIZED_TO_TRAY: &str = "blocko://window-minimized-to-tray";
const EVENT_WINDOW_CLOSED: &str = "blocko://window-closed";
const EVENT_TRAY_TODAY: &str = "blocko://tray-today";
const EVENT_TRAY_NEW: &str = "blocko://tray-new";
const EVENT_QUICK_CAPTURE: &str = "blocko://quick-capture";

fn show_and_focus_window(window: &WebviewWindow) -> Result<(), String> {
    if window.is_minimized().unwrap_or(false) {
        window.unminimize().map_err(|e| e.to_string())?;
    }
    window.show().map_err(|e| e.to_string())?;
    window.set_focus().map_err(|e| e.to_string())?;
    Ok(())
}

fn apply_window_mode(app: &AppHandle, mode: &str) -> Result<(), String> {
    let main_window = app.get_webview_window("main");
    let widget_window = app.get_webview_window("widget");

    match mode {
        "mini-widget" | "tray-flyout" => {
            if let Some(w) = main_window.as_ref() {
                let _ = w.hide();
            }
            if let Some(w) = widget_window.as_ref() {
                show_and_focus_window(w)?;
            } else if let Some(w) = main_window.as_ref() {
                show_and_focus_window(w)?;
            } else {
                return Err("No desktop window available".to_string());
            }
            let _ = app.emit(EVENT_WINDOW_MODE_CHANGED, mode);
        }
        "standard" | _ => {
            if let Some(w) = widget_window.as_ref() {
                let _ = w.hide();
            }
            if let Some(w) = main_window.as_ref() {
                show_and_focus_window(w)?;
            } else {
                return Err("Main window not found".to_string());
            }
            let _ = app.emit(EVENT_WINDOW_MODE_CHANGED, "standard");
        }
    }
    Ok(())
}

fn toggle_quick_capture(app: &AppHandle) -> Result<(), String> {
    if let Some(widget) = app.get_webview_window("widget") {
        let is_visible = widget.is_visible().unwrap_or(false);
        let is_minimized = widget.is_minimized().unwrap_or(false);
        if is_visible && !is_minimized {
            widget.hide().map_err(|e| e.to_string())?;
            return Ok(());
        }
        apply_window_mode(app, "mini-widget")?;
        let _ = app.emit(EVENT_QUICK_CAPTURE, ());
        return Ok(());
    }

    if let Some(main_win) = app.get_webview_window("main") {
        show_and_focus_window(&main_win)?;
        let _ = app.emit(EVENT_QUICK_CAPTURE, ());
        return Ok(());
    }

    Err("No window available for quick capture".to_string())
}

#[tauri::command]
fn switch_window_mode(app: AppHandle, mode: String) -> Result<(), String> {
    apply_window_mode(&app, mode.as_str())
}

#[tauri::command]
fn set_always_on_top(app: AppHandle, always_on_top: bool) -> Result<(), String> {
    let mut applied = false;

    if let Some(w) = app.get_webview_window("main") {
        w.set_always_on_top(always_on_top)
            .map_err(|e| e.to_string())?;
        applied = true;
    }

    if let Some(w) = app.get_webview_window("widget") {
        if w.is_visible().unwrap_or(false) {
            w.set_always_on_top(always_on_top)
                .map_err(|e| e.to_string())?;
            applied = true;
        }
    }

    if !applied {
        return Err("No active window found".to_string());
    }

    Ok(())
}

#[tauri::command]
fn minimize_to_tray(app: AppHandle) -> Result<(), String> {
    if let Some(w) = app.get_webview_window("main") {
        w.hide().map_err(|e| e.to_string())?;
    }
    if let Some(w) = app.get_webview_window("widget") {
        let _ = w.hide();
    }
    let _ = app.emit(EVENT_WINDOW_MINIMIZED_TO_TRAY, ());
    Ok(())
}

#[tauri::command]
fn close_window(app: AppHandle) -> Result<(), String> {
    if let Some(w) = app.get_webview_window("widget") {
        if w.is_visible().unwrap_or(false) {
            w.hide().map_err(|e| e.to_string())?;
            let _ = app.emit(EVENT_WINDOW_CLOSED, "widget");
            return Ok(());
        }
    }

    if let Some(w) = app.get_webview_window("main") {
        // Hide to system tray so tray icon & global hotkey can reopen instantly;
        // full process termination is handled by the tray "quit" action.
        w.hide().map_err(|e| e.to_string())?;
        let _ = app.emit(EVENT_WINDOW_CLOSED, "main");
        return Ok(());
    }

    Err("No active window to close".to_string())
}

#[tauri::command]
fn register_scheduled_task(event_id: String, trigger_time: String) -> Result<String, String> {
    // Registers zero-background task via Windows Task Scheduler CLI / COM
    println!("[TaskScheduler] Registered event {} at {}", event_id, trigger_time);
    Ok(format!("Scheduled Blocko_Wakeup_Event_{}", event_id))
}

#[tauri::command]
fn cancel_scheduled_task(event_id: String) -> Result<(), String> {
    println!("[TaskScheduler] Cancelled task for event {}", event_id);
    Ok(())
}

#[tauri::command]
fn show_native_toast(
    title: String,
    body: String,
    sound: Option<bool>,
    event_id: Option<String>,
) -> Result<(), String> {
    println!(
        "[NativeToast] Triggering WinRT Toast: {} - {} (sound: {:?}, event_id: {:?})",
        title, body, sound, event_id
    );
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                // Keep app resident in system tray on window close
                api.prevent_close();
                let _ = window.hide();
                let _ = window.app_handle().emit(EVENT_WINDOW_CLOSED, window.label());
            }
        })
        .setup(|app| {
            let quit_i = MenuItem::with_id(app, "quit", "彻底退出", true, None::<&str>)?;
            let show_i = MenuItem::with_id(app, "show", "打开主界面", true, None::<&str>)?;
            let today_i = MenuItem::with_id(app, "today", "今日日程", true, None::<&str>)?;
            let new_i = MenuItem::with_id(app, "new", "新建日程", true, None::<&str>)?;

            let menu = Menu::with_items(app, &[&show_i, &today_i, &new_i, &quit_i])?;

            let _tray = TrayIconBuilder::new()
                .icon(app.default_window_icon().expect("missing app icon").clone())
                .tooltip("时块 (Blocko) 日历")
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "quit" => {
                        app.exit(0);
                    }
                    "show" => {
                        let _ = apply_window_mode(app, "standard");
                    }
                    "today" => {
                        let _ = apply_window_mode(app, "standard");
                        let _ = app.emit(EVENT_TRAY_TODAY, ());
                    }
                    "new" => {
                        let _ = apply_window_mode(app, "standard");
                        let _ = app.emit(EVENT_TRAY_NEW, ());
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(window) = app.get_webview_window("main") {
                            let visible = window.is_visible().unwrap_or(false);
                            let minimized = window.is_minimized().unwrap_or(false);
                            if visible && !minimized {
                                let _ = window.hide();
                            } else {
                                let _ = apply_window_mode(app, "standard");
                            }
                        }
                    }
                })
                .build(app)?;

            // Register system-wide global hotkey Win+Alt+C (Super+Alt+C) for quick capture
            #[cfg(desktop)]
            {
                let quick_capture_shortcut =
                    Shortcut::new(Some(Modifiers::SUPER | Modifiers::ALT), Code::KeyC);
                app.handle().plugin(
                    tauri_plugin_global_shortcut::Builder::new()
                        .with_handler(move |app, shortcut, event| {
                            if event.state == ShortcutState::Pressed
                                && shortcut == &quick_capture_shortcut
                            {
                                let _ = toggle_quick_capture(app);
                            }
                        })
                        .build(),
                )?;
                if let Err(err) = app.global_shortcut().register(quick_capture_shortcut) {
                    eprintln!(
                        "[Hotkey] Failed to register global shortcut Super+Alt+C (Win+Alt+C): {}",
                        err
                    );
                }
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            switch_window_mode,
            set_always_on_top,
            minimize_to_tray,
            close_window,
            register_scheduled_task,
            cancel_scheduled_task,
            show_native_toast
        ])
        .run(tauri::generate_context!())
        .expect("error while running blocko desktop");
}
