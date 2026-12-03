use ossia_backend::{AppError, ErrorCode, Result};
use ossia_types::{MuscriptorInstallStatus, MuscriptorVariant};
use sha2::{Digest, Sha256};
static INSTALL_LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());

use std::{
    fs::{self, File},
    io::Write,
    path::Path,
    sync::{Arc, Mutex},
    time::Duration,
};

#[derive(Default, Clone)]
pub(crate) struct Manager {
    inner: Arc<Mutex<State>>,
}
#[derive(Default)]
struct State {
    generation: u64,
    cancel: Option<tokio::sync::watch::Sender<bool>>,
    downloading: bool,
    progress: u8,
    error: Option<String>,
}

impl Manager {
    pub fn status(&self, home: &Path) -> Result<MuscriptorInstallStatus> {
        let state = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        let preferences = ossia_backend::preferences::load(home)?;
        let model = preferences.muscriptor_model;
        Ok(MuscriptorInstallStatus {
            model,
            installed_models: ossia_backend::muscriptor::VARIANTS
                .into_iter()
                .filter(|&v| ossia_backend::muscriptor::installed(home, v))
                .collect(),
            supported: ossia_backend::muscriptor::supported(),
            enabled: preferences.muscriptor_enabled,
            installed: ossia_backend::muscriptor::installed(home, model),
            downloading: state.downloading,
            progress: state.progress,
            error: state.error.clone(),
        })
    }
    pub fn cancel(&self) {
        let mut state = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(cancel) = state.cancel.take() {
            let _ = cancel.send(true);
        }
        state.generation += 1;
        state.downloading = false;
        state.progress = 0;
        state.error = None;
    }

    pub fn reinstall(&self, home: std::path::PathBuf, model: MuscriptorVariant) {
        self.start(home, model);
    }

    fn start(&self, home: std::path::PathBuf, model: MuscriptorVariant) {
        let mut state = self.inner.lock().unwrap_or_else(|e| e.into_inner());
        if let Some(cancel) = state.cancel.take() {
            let _ = cancel.send(true);
        }
        state.generation += 1;
        state.error = None;
        state.progress = 0;
        state.downloading = false;
        if !ossia_backend::muscriptor::supported() {
            return;
        }
        let generation = state.generation;
        let (sender, receiver) = tokio::sync::watch::channel(false);
        state.cancel = Some(sender);
        state.downloading = true;
        let inner = self.inner.clone();
        tauri::async_runtime::spawn(async move {
            let result = install(&home, receiver, inner.clone(), generation, model).await;
            let mut state = inner.lock().unwrap_or_else(|e| e.into_inner());
            if state.generation == generation {
                state.downloading = false;
                state.cancel = None;
                state.error = result.err().map(|e| e.message);
            }
        });
    }
}

fn request_failure(error: reqwest::Error) -> AppError {
    failure(error.without_url())
}

fn failure(error: impl std::fmt::Display) -> AppError {
    AppError::new(ErrorCode::StorageError, error.to_string())
}

async fn install(
    home: &Path,
    cancelled: tokio::sync::watch::Receiver<bool>,
    inner: Arc<Mutex<State>>,
    generation: u64,
    variant: MuscriptorVariant,
) -> Result<()> {
    let model = ossia_backend::muscriptor::model(variant);
    let base = format!(
        "https://huggingface.co/{}/resolve/{}/{}",
        model.repository, model.revision, model.directory
    );
    install_from(
        home,
        cancelled,
        inner,
        generation,
        base.trim_end_matches('/'),
        model.files,
        variant,
        |path: &Path| File::create(path),
    )
    .await
}

async fn install_from<F, W>(
    home: &Path,
    mut cancelled: tokio::sync::watch::Receiver<bool>,
    inner: Arc<Mutex<State>>,
    generation: u64,
    base: &str,
    files: &[(&str, u64, &str)],
    variant: MuscriptorVariant,
    create_file: F,
) -> Result<()>
where
    F: Fn(&Path) -> std::io::Result<W>,
    W: Write,
{
    let _guard = tokio::select! {
        guard = INSTALL_LOCK.lock() => guard,
        _ = cancelled.changed() => return Err(failure("Download cancelled")),
    };
    let root = home.join("audio/muscriptor");
    fs::create_dir_all(&root).map_err(failure)?;
    let stage = tempfile::Builder::new()
        .prefix(".install-")
        .tempdir_in(&root)
        .map_err(failure)?;
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(1800))
        .build()
        .map_err(failure)?;
    let total: u64 = files.iter().map(|(_, size, _)| size).sum();
    let mut done = 0u64;
    for (name, expected_size, expected_hash) in files {
        if *cancelled.borrow() {
            return Err(failure("Download cancelled"));
        }
        let url = format!("{base}/{name}");
        let mut response = tokio::select! { result = client.get(url).send() => result.map_err(request_failure)?.error_for_status().map_err(request_failure)?, _ = cancelled.changed() => return Err(failure("Download cancelled")) };
        let mut file = create_file(&stage.path().join(name)).map_err(failure)?;
        let mut hash = Sha256::new();
        let mut size = 0u64;
        loop {
            let chunk = tokio::select! { chunk = response.chunk() => chunk.map_err(request_failure)?, _ = cancelled.changed() => return Err(failure("Download cancelled")) };
            let Some(chunk) = chunk else {
                break;
            };
            size += chunk.len() as u64;
            if size > *expected_size {
                return Err(failure("Model file exceeds expected size"));
            }
            hash.update(&chunk);
            file.write_all(&chunk).map_err(failure)?;
            let mut state = inner.lock().unwrap_or_else(|e| e.into_inner());
            if state.generation == generation {
                state.progress = ((done + size) * 100 / total) as u8;
            }
        }
        let actual: String = hash
            .finalize()
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect();
        if size != *expected_size || actual != *expected_hash {
            return Err(failure("Model file checksum mismatch"));
        }
        done += size;
    }
    if *cancelled.borrow() {
        return Err(failure("Download cancelled"));
    }
    let destination = ossia_backend::muscriptor::model_dir(home, variant);
    if destination.exists() {
        let backup = tempfile::Builder::new()
            .prefix(".old-")
            .tempdir_in(&root)
            .map_err(failure)?;
        let old = backup.path().join("model");
        fs::rename(&destination, &old).map_err(failure)?;
        if let Err(error) = fs::rename(stage.path(), &destination) {
            fs::rename(&old, &destination).map_err(|rollback| {
                failure(format!("{error}; cannot restore model: {rollback}"))
            })?;
            return Err(failure(error));
        }
    } else {
        fs::rename(stage.path(), &destination).map_err(failure)?;
    }
    Ok(())
}

#[cfg(test)]
#[path = "../tests/unit/muscriptor_install.rs"]
mod tests;
