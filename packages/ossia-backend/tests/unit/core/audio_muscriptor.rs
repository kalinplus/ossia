use super::*;
use ossia_engine::UiPreferences;

#[cfg(windows)]
#[test]
fn worker_starts_without_visible_console() {
    use windows_sys::Win32::{
        System::Console::GetConsoleWindow, UI::WindowsAndMessaging::IsWindowVisible,
    };

    use std::os::windows::process::CommandExt;
    use windows_sys::Win32::System::Threading::DETACHED_PROCESS;

    const CHILD: &str = "OSSIA_TEST_AUDIO_WORKER_CONSOLE";
    if std::env::var_os(CHILD).as_deref() == Some(std::ffi::OsStr::new("worker")) {
        let window = unsafe { GetConsoleWindow() };
        assert!(window.is_null() || unsafe { IsWindowVisible(window) } == 0);
        return;
    }

    let mut command = Command::new(std::env::current_exe().unwrap());
    command
        .args([
            "--exact",
            "core::audio::muscriptor::tests::worker_starts_without_visible_console",
        ])
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    if std::env::var_os(CHILD).is_some() {
        command.env(CHILD, "worker");
        configure_worker(&mut command);
    } else {
        command.env(CHILD, "parent");
        command.creation_flags(DETACHED_PROCESS);
    }
    let output = command.output().unwrap();
    assert!(
        output.status.success(),
        "{}",
        String::from_utf8_lossy(&output.stdout)
    );
    assert!(String::from_utf8_lossy(&output.stdout).contains("1 passed"));
}

#[test]
fn confirmation_reuses_original_model_after_selection_changes() {
    let home = tempfile::tempdir().unwrap();
    let preferences = UiPreferences {
        muscriptor_enabled: true,
        muscriptor_model: MuscriptorVariant::MediumFp16,
        ..UiPreferences::default()
    };
    crate::preferences::save(home.path(), &preferences).unwrap();
    let input = b"original audio";
    let input_hash = ContentHash::of(input);
    let token = ContentHash::of(b"confirmed candidate");
    let model = crate::muscriptor::model(MuscriptorVariant::SmallFp32);
    let root = home.path().join("imports/audio/muscriptor");
    let cache = root.join(format!(
        "{input_hash}-{}-{}",
        model.revision,
        crate::muscriptor::ADAPTER_VERSION
    ));
    fs::create_dir_all(&cache).unwrap();
    let midi = include_bytes!(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../../tests/fixtures/inputs/midi-valid.mid"
    ));
    fs::write(cache.join("output.mid"), midi).unwrap();
    let old = std::time::SystemTime::now() - Duration::from_secs(3600);
    fs::File::options()
        .write(true)
        .open(cache.join("output.mid"))
        .unwrap()
        .set_modified(old)
        .unwrap();
    fs::write(cache.join("output.sha256"), ContentHash::of(midi).as_str()).unwrap();
    fs::write(cache.join(format!("confirmation-{token}")), b"").unwrap();
    let mut context = RunContext::new(Duration::from_secs(5));
    context.model_service = Some("muscriptor-small-fp32".into());
    context.model_service_config = Some(
        super::super::super::model_services::muscriptor_fingerprint(MuscriptorVariant::SmallFp32),
    );
    let (result, _, _, variant) = transcribe(home.path(), input, Some(&token), &context).unwrap();
    assert_eq!(result, midi);
    assert!(
        fs::metadata(cache.join("output.mid"))
            .unwrap()
            .modified()
            .unwrap()
            > old
    );
    assert_eq!(variant, MuscriptorVariant::SmallFp32);
    let other_token = ContentHash::of(b"unknown candidate");
    assert_eq!(
        transcribe(home.path(), input, Some(&other_token), &context)
            .unwrap_err()
            .code,
        ErrorCode::Conflict
    );
}

#[test]
fn rejects_model_change_after_job_submission() {
    let home = tempfile::tempdir().unwrap();
    let preferences = UiPreferences {
        muscriptor_enabled: true,
        muscriptor_model: MuscriptorVariant::SmallFp32,
        ..UiPreferences::default()
    };
    crate::preferences::save(home.path(), &preferences).unwrap();
    let mut context = RunContext::new(Duration::from_secs(5));
    context.model_service = Some("muscriptor-small-fp32".into());
    context.model_service_config = Some(
        super::super::super::model_services::muscriptor_fingerprint(MuscriptorVariant::MediumInt4),
    );
    assert_eq!(
        transcribe(home.path(), b"audio", None, &context)
            .unwrap_err()
            .code,
        ErrorCode::Conflict
    );
}
