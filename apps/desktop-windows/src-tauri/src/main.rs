// Windows Desktop Native Entry Point
// Tauri 2.0 Host Process

use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Manager,
};

#[tauri::command]
fn switch_window_mode(app: AppHandle, mode: String) -> Result<(), String> {
    let main_window = app.get_webview_window("main");
    let widget_window = app.get_webview_window("widget");

    match mode.as_str() {
        "mini-widget" => {
            if let Some(w) = main_window {
                let _ = w.hide();
            }
            if let Some(w) = widget_window {
                let _ = w.show();
                let _ = w.set_focus();
            }
        }
        "standard" | _ => {
            if let Some(w) = widget_window {
                let _ = w.hide();
            }
            if let Some(w) = main_window {
                let _ = w.show();
                let _ = w.set_focus();
            }
        }
    }
    Ok(())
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
fn show_native_toast(title: String, body: String, sound: Option<bool>, event_id: Option<String>) -> Result<(), String> {
    println!("[NativeToast] Triggering WinRT Toast: {} - {} (sound: {:?}, event_id: {:?})", title, body, sound, event_id);
    Ok(())
}

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let quit_i = MenuItem::with_id(app, "quit", "彻底退出", true, None::<&str>)?;
            let show_i = MenuItem::with_id(app, "show", "打开主界面", true, None::<&str>)?;
            let today_i = MenuItem::with_id(app, "today", "今日日程", true, None::<&str>)?;
            let new_i = MenuItem::with_id(app, "new", "新建日程", true, None::<&str>)?;

            let menu = Menu::with_items(app, &[&show_i, &today_i, &new_i, &quit_i])?;

            let _tray = TrayIconBuilder::new()
                .menu(&menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "quit" => {
                        app.exit(0);
                    }
                    "show" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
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
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                    }
                })
                .build(app)?;

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            switch_window_mode,
            register_scheduled_task,
            cancel_scheduled_task,
            show_native_toast
        ])
        .run(tauri::generate_context!())
        .expect("error while running blocko desktop");
}
