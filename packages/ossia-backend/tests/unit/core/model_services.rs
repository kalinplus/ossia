use super::*;

fn service(
    id: &'static str,
    capability: &'static str,
    formats: Vec<&'static str>,
    ready: bool,
) -> ModelService {
    ModelService {
        id,
        name: id,
        location: "local",
        capabilities: vec![ModelCapability {
            id: capability,
            formats,
            languages: None,
        }],
        ready,
        status: "test",
    }
}

#[test]
fn audio_selection_filters_capability_and_format_and_requires_choice() {
    let services = vec![
        service("first", "audio_transcription", vec!["wav"], true),
        service("second", "audio_transcription", vec!["wav"], true),
        service("third", "audio_transcription", vec!["flac"], true),
        service("score", "score_transcription", vec!["wav"], true),
    ];
    let error = select_audio_from(services, None, "wav").unwrap_err();
    assert_eq!(
        error.detail.unwrap()["services"],
        serde_json::json!(["first", "second"])
    );
    assert_eq!(
        select_audio_from(
            vec![service("second", "audio_transcription", vec!["wav"], true)],
            Some("second"),
            "wav"
        )
        .unwrap(),
        "second"
    );
    assert!(select_audio_from(
        vec![service("second", "audio_transcription", vec!["wav"], false)],
        Some("second"),
        "wav"
    )
    .is_err());
    assert!(select_audio_from(
        vec![service("second", "audio_transcription", vec!["flac"], true)],
        Some("second"),
        "wav"
    )
    .is_err());
}

#[test]
#[cfg(all(target_os = "macos", target_arch = "aarch64"))]
fn selected_model_controls_audio_readiness() {
    let home = tempfile::tempdir().unwrap();
    let mut preferences = UiPreferences {
        muscriptor_enabled: true,
        muscriptor_model: ossia_types::MuscriptorVariant::SmallFp32,
        ..UiPreferences::default()
    };
    crate::preferences::save(home.path(), &preferences).unwrap();
    let small = crate::muscriptor::model(ossia_types::MuscriptorVariant::SmallFp32);
    let directory =
        crate::muscriptor::model_dir(home.path(), ossia_types::MuscriptorVariant::SmallFp32);
    std::fs::create_dir_all(&directory).unwrap();
    for (name, length, _) in small.files {
        std::fs::File::create(directory.join(name))
            .unwrap()
            .set_len(*length)
            .unwrap();
    }
    assert_eq!(
        select_audio(home.path(), None, ossia_types::InputFormat::Wav).unwrap(),
        "muscriptor"
    );
    preferences.muscriptor_model = ossia_types::MuscriptorVariant::MediumFp16;
    crate::preferences::save(home.path(), &preferences).unwrap();
    assert_eq!(
        select_audio(home.path(), None, ossia_types::InputFormat::Wav)
            .unwrap_err()
            .code,
        ErrorCode::RuntimeUnavailable
    );
}
