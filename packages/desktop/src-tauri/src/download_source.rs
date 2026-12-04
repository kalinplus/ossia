use ossia_types::UpdateSource;

pub(crate) const OSSIA_SOURCE: &str = "https://ossia-releases.maisow.com";

pub(crate) fn url(source: UpdateSource, upstream: &str, path: &str) -> String {
    match source {
        UpdateSource::Github => upstream.to_owned(),
        UpdateSource::Ossia => format!("{OSSIA_SOURCE}/dependencies/{path}"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn selects_source_without_fallback() {
        assert_eq!(
            url(UpdateSource::Github, "https://example.org/file", "x/1/file"),
            "https://example.org/file"
        );
        assert_eq!(
            url(UpdateSource::Ossia, "https://example.org/file", "x/1/file"),
            format!("{OSSIA_SOURCE}/dependencies/x/1/file")
        );
    }
}
