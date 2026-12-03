import { invoke } from '@tauri-apps/api/core';
import { ExternalLink } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import type { ToastKind } from '../../components/Toast.tsx';
import { describe } from '../../errors.ts';
import type { MuscriptorInstallStatus, MuscriptorVariant } from '../../generated/protocol.ts';
import { useI18n } from '../../i18n.tsx';

const projectUrl = 'https://github.com/muscriptor/muscriptor';
const termsUrl = 'https://huggingface.co/MuScriptor/muscriptor-medium';
const models: { id: MuscriptorVariant; label: string; size: string; source: string }[] = [
  {
    id: 'small-fp32',
    label: 'Small FP32',
    size: '393 MiB',
    source: 'unifolia/muscriptor-small-onnx',
  },
  {
    id: 'medium-int4',
    label: 'Medium INT4',
    size: '213 MiB',
    source: 'happyme531/muscriptor-medium-onnx',
  },
  {
    id: 'medium-fp16',
    label: 'Medium FP16',
    size: '605 MiB',
    source: 'happytunesai/muscriptor-medium-onnx',
  },
];

export function AudioSettingsPage({
  native,
  notify,
}: {
  native: boolean;
  notify: (message: string, kind?: ToastKind) => void;
}) {
  const { t } = useI18n();
  const [status, setStatus] = useState<MuscriptorInstallStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const statusRequest = useRef(0);
  const lastError = useRef<string | null>(null);

  useEffect(() => {
    if (!native) return;
    let active = true;
    const refresh = () => {
      if (busyRef.current) return;
      const request = ++statusRequest.current;
      void invoke<MuscriptorInstallStatus>('management_muscriptor_status')
        .then((value) => {
          if (active && request === statusRequest.current && !busyRef.current) {
            setStatus(value);
            lastError.current = null;
          }
        })
        .catch((error) => {
          if (active && request === statusRequest.current && !busyRef.current) {
            const message = describe(error);
            if (message !== lastError.current) notify(message, 'error');
            lastError.current = message;
          }
        });
    };
    refresh();
    const timer = window.setInterval(refresh, 1000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [native, notify]);

  async function setEnabled(enabled: boolean) {
    busyRef.current = true;
    statusRequest.current++;
    setBusy(true);
    try {
      await invoke('management_muscriptor_set_enabled', { enabled });
      setStatus(await invoke<MuscriptorInstallStatus>('management_muscriptor_status'));
    } catch (error) {
      notify(describe(error), 'error');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function download() {
    busyRef.current = true;
    statusRequest.current++;
    setBusy(true);
    try {
      await invoke(
        status?.downloading
          ? 'management_muscriptor_cancel_download'
          : 'management_muscriptor_reinstall',
      );
      setStatus(await invoke<MuscriptorInstallStatus>('management_muscriptor_status'));
    } catch (error) {
      notify(describe(error), 'error');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  async function setModel(model: MuscriptorVariant) {
    busyRef.current = true;
    statusRequest.current++;
    setBusy(true);
    try {
      await invoke('management_muscriptor_set_model', { model });
      setStatus(await invoke<MuscriptorInstallStatus>('management_muscriptor_status'));
    } catch (error) {
      notify(describe(error), 'error');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  const selectedModel = models.find((model) => model.id === (status?.model ?? 'medium-int4'));

  return (
    <section className="page-section settings-page" aria-labelledby="audio-title">
      <div className="page-intro">
        <h1 id="audio-title">{t('audioTranscription')}</h1>
        <p>{t('audioDescription')}</p>
      </div>
      <div className="settings-groups">
        <section className="settings-group" aria-labelledby="muscriptor-title">
          <h2 className="settings-group-title" id="muscriptor-title">
            MuScriptor
            <a
              className="omr-docs-link audiveris-link"
              href={projectUrl}
              target="_blank"
              rel="noreferrer"
              aria-label={t('audioProjectWebsite')}
              title={t('audioProjectWebsite')}
              onClick={(event) => {
                if (native) {
                  event.preventDefault();
                  void invoke('open_external_url', { url: projectUrl }).catch((error) =>
                    notify(describe(error), 'error'),
                  );
                }
              }}
            >
              <ExternalLink aria-hidden="true" />
            </a>
          </h2>
          <div className="settings-list">
            <div className="settings-row">
              <div className="setting-copy">
                <span className="setting-label" id="muscriptor-label">
                  {t('audioEnabled')}
                </span>
                <span className="setting-note" id="muscriptor-description">
                  {t('audioModelDescription')}{' '}
                  <a
                    href={termsUrl}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(event) => {
                      if (native) {
                        event.preventDefault();
                        void invoke('open_external_url', { url: termsUrl }).catch((error) =>
                          notify(describe(error), 'error'),
                        );
                      }
                    }}
                  >
                    {t('audioUpstreamTerms')}
                  </a>
                </span>
                {status && !status.supported && (
                  <span className="setting-note">{t('audioUnsupported')}</span>
                )}
              </div>
              <div className="omr-install-control">
                <button
                  className="switch"
                  type="button"
                  role="switch"
                  aria-labelledby="muscriptor-label"
                  aria-describedby="muscriptor-description"
                  aria-checked={status?.enabled ?? false}
                  disabled={!native || busy || !status?.supported}
                  onClick={() => void setEnabled(!status?.enabled)}
                >
                  <span />
                </button>
              </div>
            </div>
            {status?.enabled && (
              <div className="settings-row audio-model-row">
                <div className="setting-copy">
                  <span className="setting-label">{t('audioModel')}</span>
                  {selectedModel && (
                    <span className="setting-note">
                      {t('audioSource', { source: selectedModel.source })}
                      <a
                        className="omr-docs-link audiveris-link"
                        href={`https://huggingface.co/${selectedModel.source}`}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={t('audioSourceWebsite')}
                        title={t('audioSourceWebsite')}
                        onClick={(event) => {
                          if (native) {
                            event.preventDefault();
                            void invoke('open_external_url', {
                              url: `https://huggingface.co/${selectedModel.source}`,
                            }).catch((error) => notify(describe(error), 'error'));
                          }
                        }}
                      >
                        <ExternalLink aria-hidden="true" />
                      </a>
                    </span>
                  )}
                  {selectedModel && (
                    <span className="setting-note">
                      {t(status.installed ? 'audioModelSize' : 'audioDownloadSize', {
                        size: selectedModel.size,
                      })}
                    </span>
                  )}
                  {status.error && (
                    <span className="setting-note" role="alert">
                      {status.error}
                    </span>
                  )}
                </div>
                <div className="audio-model-controls">
                  <div className="audio-model-select">
                    <select
                      className="settings-select"
                      aria-label={t('audioModel')}
                      value={status.model}
                      disabled={!native || busy || !status.supported}
                      onChange={(event) => {
                        const selected = models.find((model) => model.id === event.target.value);
                        if (selected && selected.id !== status.model) void setModel(selected.id);
                      }}
                    >
                      {models.map((model) => (
                        <option key={model.id} value={model.id}>
                          {status.installedModels.includes(model.id)
                            ? t('audioModelOptionInstalled', { model: model.label })
                            : model.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="audio-download-control">
                    {status.downloading && (
                      <span
                        className="setting-note"
                        role="progressbar"
                        aria-label={t('audioDownloading', { percent: status.progress })}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={status.progress}
                      >
                        {status.progress}%
                      </span>
                    )}
                    <button
                      className="secondary-button"
                      type="button"
                      disabled={busy}
                      onClick={() => void download()}
                    >
                      {status.downloading
                        ? t('audioCancelDownload')
                        : status.error
                          ? t('audioRetry')
                          : status.installed
                            ? t('audioReinstall')
                            : t('audioDownload')}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </section>
  );
}
