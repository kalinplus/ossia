//! Audio transcription routing; each provider owns its execution and artifacts.
mod muscriptor;

use crate::{invalid, Result};
use ossia_engine::RunContext;
use ossia_types::{AudioTranscriptionModel, ContentHash, InputFormat};
use std::path::{Path, PathBuf};

pub(super) struct Transcription {
    pub bytes: Vec<u8>,
    pub format: InputFormat,
    pub retained: PathBuf,
    pub original: PathBuf,
    pub model: AudioTranscriptionModel,
}

pub(super) fn confirmed_variant(
    home: &Path,
    input: &[u8],
    confirmation: &ContentHash,
    options: Option<&ossia_types::AudioOptions>,
) -> Option<ossia_types::MuscriptorVariant> {
    muscriptor::confirmed_variant(home, input, confirmation, options)
}

pub(super) fn transcribe(
    home: &Path,
    input: &[u8],
    format: InputFormat,
    confirmation: Option<&ContentHash>,
    context: &RunContext,
) -> Result<Transcription> {
    match context.model_service.as_deref() {
        Some(service)
            if super::model_services::muscriptor_variant(service).is_some()
                && format == InputFormat::Wav =>
        {
            let (bytes, retained, original, variant) =
                muscriptor::transcribe(home, input, confirmation, context)?;
            let model = crate::muscriptor::model(variant);
            Ok(Transcription {
                bytes,
                format: InputFormat::Midi,
                retained,
                original,
                model: AudioTranscriptionModel {
                    model: model.repository.into(),
                    variant: Some(variant.id().into()),
                    instruments: context
                        .audio_options
                        .as_ref()
                        .and_then(|o| o.instruments.clone()),
                    revision: model.revision.into(),
                    runtime: "ONNX Runtime 1.31 CPU".into(),
                    adapter_version: crate::muscriptor::ADAPTER_VERSION.into(),
                },
            })
        }
        Some(_) => Err(invalid("unknown audio transcription service")),
        None => Err(invalid("audio transcription service was not selected")),
    }
}
