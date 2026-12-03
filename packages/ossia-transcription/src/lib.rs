//! Transcription input validation and shared model adapters.

pub mod audiveris;
pub mod formats;

type Result<T> = std::result::Result<T, ossia_types::AppError>;
