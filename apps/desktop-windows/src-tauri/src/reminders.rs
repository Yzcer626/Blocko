use serde::{Deserialize, Serialize};
use std::sync::Mutex;
use tauri::{AppHandle, Manager, State};
use uuid::Uuid;
use windows::{
    core::{Interface, HSTRING},
    Data::Xml::Dom::XmlDocument,
    Foundation::{DateTime, IReference, PropertyValue},
    UI::Notifications::{
        ScheduledToastNotification, ToastNotification, ToastNotificationManager, ToastNotifier,
    },
};
use winreg::{
    enums::{HKEY_CLASSES_ROOT, HKEY_CURRENT_USER},
    RegKey,
};

#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Target {
    pub event_id: String,
    pub occurrence_start: i64,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Reminder {
    id: String,
    title: String,
    body: String,
    trigger_timestamp: i64,
    extra: Target,
}

#[derive(Default)]
pub struct Activation(pub Mutex<Option<Target>>);

fn identity(app: &AppHandle) -> String {
    let id = &app.config().identifier;
    if cfg!(debug_assertions) {
        format!("{id}.debug")
    } else {
        id.clone()
    }
}

fn register_identity(id: &str) -> std::io::Result<()> {
    let classes = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey_with_flags("Software\\Classes", winreg::enums::KEY_WRITE)?;
    let (app, _) = classes.create_subkey(format!("AppUserModelId\\{id}"))?;
    app.set_value("DisplayName", &"时块 (Blocko)")?;
    let exe = std::env::current_exe()?;
    let scheme = format!("{id}.reminder");
    // MSI owns its release protocol. Avoid shadowing it with a per-user command
    // that would survive uninstall. Windows Installer can store a short path.
    let handler = RegKey::predef(HKEY_CLASSES_ROOT)
        .open_subkey(format!("{scheme}\\shell\\open\\command"))
        .and_then(|key| key.get_value::<String, _>(""));
    if let Ok(command) = handler {
        if let Some(path) = command
            .strip_prefix('"')
            .and_then(|c| c.strip_suffix("\" \"%1\""))
        {
            if let (Ok(actual), Ok(current)) =
                (std::fs::canonicalize(path), std::fs::canonicalize(&exe))
            {
                if actual == current {
                    return Ok(());
                }
            }
        }
    }
    let (protocol, _) = classes.create_subkey(scheme)?;
    protocol.set_value("", &"URL:Blocko 日程提醒")?;
    protocol.set_value("URL Protocol", &"")?;
    let (cmd, _) = protocol.create_subkey("shell\\open\\command")?;
    cmd.set_value("", &format!("\"{}\" \"%1\"", exe.display()))
}

fn parse_target(id: &str, uri: &str) -> Option<Target> {
    let path = uri.strip_prefix(&format!("{id}.reminder://event/"))?;
    let (event, start) = path.split_once('/')?;
    let event_id = Uuid::parse_str(event).ok()?.hyphenated().to_string();
    let occurrence_start: i64 = start.parse().ok()?;
    if occurrence_start < 0 || occurrence_start > 8_640_000_000_000_000 {
        return None;
    }
    Some(Target {
        event_id,
        occurrence_start,
    })
}

pub fn activate(app: &AppHandle, args: impl IntoIterator<Item = String>) {
    if let Some(target) = args
        .into_iter()
        .find_map(|arg| parse_target(&identity(app), &arg))
    {
        *app.state::<Activation>().0.lock().unwrap() = Some(target);
        if let Some(window) = app.get_webview_window("main") {
            let _ = window.eval("window.dispatchEvent(new Event('blocko-reminder-open'))");
        }
    }
}

#[tauri::command]
pub fn take_reminder_activation(
    window: tauri::WebviewWindow,
    state: State<'_, Activation>,
) -> Option<Target> {
    if window.label() != "main" {
        return None;
    }
    state.0.lock().unwrap().take()
}

fn escape_xml(text: &str) -> String {
    text.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
}

fn keys(id: &str) -> (HSTRING, HSTRING) {
    // Both fields fit the 16-character limit, including on older Windows versions.
    let key = Uuid::new_v5(&Uuid::NAMESPACE_OID, id.as_bytes())
        .simple()
        .to_string();
    (HSTRING::from(&key[..16]), HSTRING::from(&key[16..]))
}

// Unpackaged desktop identities must send one toast before their first scheduled
// notification can be delivered. Use the Windows Community Toolkit's silent bootstrap.
fn prime_notifier(id: &str, app_id: &HSTRING, notifier: &ToastNotifier) -> Result<(), String> {
    let key = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey_with_flags(
            format!("Software\\Classes\\AppUserModelId\\{id}"),
            winreg::enums::KEY_READ | winreg::enums::KEY_WRITE,
        )
        .map_err(|e| e.to_string())?;
    if key
        .get_value::<u32, _>("BlockoNotificationReady")
        .unwrap_or(0)
        == 1
    {
        return Ok(());
    }
    let prime = || -> windows::core::Result<()> {
        let xml = XmlDocument::new()?;
        xml.LoadXml(&HSTRING::from(r#"<toast><visual><binding template="ToastGeneric"><text>时块日程提醒</text></binding></visual><audio silent="true"/></toast>"#))?;
        let toast = ToastNotification::CreateToastNotification(&xml)?;
        let tag = HSTRING::from("blocko-init");
        let group = HSTRING::from("setup");
        toast.SetTag(&tag)?;
        toast.SetGroup(&group)?;
        toast.SetSuppressPopup(true)?;
        let expiry = std::time::SystemTime::now() + std::time::Duration::from_secs(15);
        let ticks = expiry
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap_or_default()
            .as_millis() as i64
            * 10_000
            + 116_444_736_000_000_000;
        let expires: IReference<DateTime> = PropertyValue::CreateDateTime(DateTime {
            UniversalTime: ticks,
        })?
        .cast()?;
        toast.SetExpirationTime(&expires)?;
        notifier.Show(&toast)?;
        ToastNotificationManager::History()?.RemoveGroupedTagWithId(&tag, &group, app_id)
    };
    prime().map_err(|e| e.to_string())?;
    key.set_value("BlockoNotificationReady", &1u32)
        .map_err(|e| e.to_string())
}

fn remove(notifier: &ToastNotifier, app_id: &HSTRING, id: &str) -> windows::core::Result<()> {
    let (tag, group) = keys(id);
    let pending = notifier.GetScheduledToastNotifications()?;
    for toast in pending {
        if toast.Tag()? == tag && toast.Group()? == group {
            notifier.RemoveFromSchedule(&toast)?;
        }
    }
    ToastNotificationManager::History()?.RemoveGroupedTagWithId(&tag, &group, app_id)
}

#[tauri::command]
pub fn cancel_scheduled_task(app: AppHandle, event_id: String) -> Result<(), String> {
    let id = identity(&app);
    let app_id = HSTRING::from(id.as_str());
    let notifier =
        ToastNotificationManager::CreateToastNotifierWithId(&app_id).map_err(|e| e.to_string())?;
    remove(&notifier, &app_id, &event_id).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn clear_scheduled_reminders(app: AppHandle) -> Result<(), String> {
    let id = HSTRING::from(identity(&app));
    let clear = || -> windows::core::Result<()> {
        let notifier = ToastNotificationManager::CreateToastNotifierWithId(&id)?;
        for toast in notifier.GetScheduledToastNotifications()? {
            notifier.RemoveFromSchedule(&toast)?;
        }
        ToastNotificationManager::History()?.ClearWithId(&id)
    };
    clear().map_err(|e| e.to_string())
}

#[tauri::command]
pub fn register_scheduled_task(app: AppHandle, notification: Reminder) -> Result<(), String> {
    let id = identity(&app);
    register_identity(&id).map_err(|e| e.to_string())?;
    let event = Uuid::parse_str(&notification.extra.event_id).map_err(|e| e.to_string())?;
    let uri = format!(
        "{id}.reminder://event/{event}/{}",
        notification.extra.occurrence_start
    );
    if parse_target(&id, &uri).is_none() {
        return Err("Invalid notification target".into());
    }
    let ticks = notification
        .trigger_timestamp
        .checked_add(11_644_473_600_000)
        .and_then(|ms| ms.checked_mul(10_000))
        .ok_or("Invalid notification time")?;
    let app_id = HSTRING::from(id.as_str());
    let notifier =
        ToastNotificationManager::CreateToastNotifierWithId(&app_id).map_err(|e| e.to_string())?;
    prime_notifier(&id, &app_id, &notifier)?;
    let schedule = || -> windows::core::Result<()> {
        let xml = XmlDocument::new()?;
        xml.LoadXml(&HSTRING::from(format!(
            r#"<toast activationType="protocol" launch="{uri}"><visual><binding template="ToastGeneric"><text>{}</text><text>{}</text></binding></visual></toast>"#,
            escape_xml(&notification.title), escape_xml(&notification.body)
        )))?;
        let toast = ScheduledToastNotification::CreateScheduledToastNotification(
            &xml,
            DateTime {
                UniversalTime: ticks,
            },
        )?;
        let (tag, group) = keys(&notification.id);
        toast.SetTag(&tag)?;
        toast.SetGroup(&group)?;
        remove(&notifier, &app_id, &notification.id)?;
        notifier.AddToSchedule(&toast)
    };
    schedule().map_err(|e| e.to_string())
}
