# Deploy Ossia API

[中文](README_zh.md)

Ossia API hosts model services. The current release provides optical music
recognition (OMR) with Audiveris; audio transcription is not yet available.
This guide uses Ubuntu 24.04 x86-64, systemd and a TLS reverse proxy. The OMR
worker handles one job at a time and requires installed Audiveris 5.11.0, its
Java runtime and OCR language data. Allow sufficient CPU, memory and disk for
the scores and results.

## Build

From the repository root, use Docker to build and extract the Linux binary:

```sh
docker buildx build --platform linux/amd64 --load \
  -f packages/ossia-api/deploy/Dockerfile -t ossia-api-builder .
docker create --platform linux/amd64 --name ossia-api-build ossia-api-builder
docker cp ossia-api-build:/src/target/release/ossia-api ./ossia-api-linux-amd64
docker rm ossia-api-build
```

Alternatively install Rust 1.91 or newer, `cmake`, `clang`, `libclang-dev` and
`pkg-config`, then run `cargo build --release --locked -p ossia-api` on Linux
x86-64. Copy the binary and `packages/ossia-api/deploy/` to the server.

## Install OMR dependencies

Install the upstream Audiveris 5.11.0 Ubuntu package. The XDG directories allow
its desktop-menu setup on a minimal server; GTK 3 is required in batch mode.
The upstream package includes Java.

```sh
sudo apt update
sudo apt install -y curl ca-certificates libgtk-3-0t64
curl -fL -o /tmp/audiveris.deb \
  https://github.com/Audiveris/audiveris/releases/download/5.11.0/Audiveris-5.11.0-ubuntu24.04-x86_64.deb
sudo mkdir -p /usr/share/desktop-directories /usr/share/applications /etc/xdg/menus
sudo apt install /tmp/audiveris.deb
/opt/audiveris/bin/Audiveris -version
```

Set `-Xmx1024m` in `/opt/audiveris/lib/app/Audiveris.cfg`, retaining any
`java-options=` prefix. Startup rejects a heap limit above 1300 MiB. Review it
after reinstalling Audiveris. The example service limits memory to 1300 MiB and
swap to 2 GiB; adjust limits for the server and workload.

```sh
sudo useradd --system --user-group --home /var/lib/ossia-api --shell /usr/sbin/nologin ossia-api
sudo install -d -o ossia-api -g ossia-api -m 0755 /var/lib/ossia-api /var/lib/ossia-api/tessdata
curl -fL -o /tmp/eng.traineddata https://github.com/tesseract-ocr/tessdata/raw/main/eng.traineddata
sudo install -o ossia-api -g ossia-api -m 0644 /tmp/eng.traineddata /var/lib/ossia-api/tessdata/eng.traineddata
```

Install additional Tesseract language files in the same directory and list them
in `OSSIA_OMR_LANGUAGES`. Each configured file must be readable by the service.

## Configure and run

```sh
sudo install -o root -g root -m 0755 ossia-api-linux-amd64 /usr/local/bin/ossia-api
sudo install -o root -g root -m 0644 packages/ossia-api/deploy/ossia-api.service /etc/systemd/system/ossia-api.service
sudo install -o root -g root -m 0600 packages/ossia-api/deploy/ossia-api.env.example /etc/ossia-api.env
sudoedit /etc/ossia-api.env
sudo systemctl daemon-reload
sudo systemctl enable --now ossia-api
sudo systemctl status ossia-api
sudo journalctl -u ossia-api -n 100 --no-pager
```

Set `OSSIA_API_TOKEN` to a long random single-line value without whitespace;
`openssl rand -hex 32` generates one. Keep the environment file mode `0600`.
`OSSIA_API_LISTEN` defaults to `127.0.0.1:3212`. The relevant settings are:

| Variable                    | Purpose                                                       |
| --------------------------- | ------------------------------------------------------------- |
| `OSSIA_API_HOME`            | Absolute data directory, default `/var/lib/ossia-api`.        |
| `OSSIA_API_LISTEN`          | IP socket address, default `127.0.0.1:3212`.                  |
| `OSSIA_API_TOKEN`           | Required bearer token.                                        |
| `AUDIVERIS_BIN`             | Audiveris executable, default `/opt/audiveris/bin/Audiveris`. |
| `OSSIA_OMR_LANGUAGES`       | Comma- or plus-separated language names in `<home>/tessdata`. |
| `OSSIA_OMR_MAX_JOB_SECONDS` | OMR job deadline, default 1800 seconds.                       |

`--home` and `--listen` override their environment variables. Legacy
`OSSIA_OMR_HOME`, `OSSIA_OMR_LISTEN` and `OSSIA_OMR_TOKEN` are accepted when
the corresponding `OSSIA_API_*` variable is absent. Update systemd's
`ReadWritePaths` and directory ownership when changing the data directory.

## Network and client

Keep the listener on loopback and expose it through an HTTPS reverse proxy.
Forward `Authorization` and allow at least 129 MiB per request; the maximum
file size is 128 MiB. A root-mounted Nginx example is:

```nginx
server {
    listen 443 ssl;
    server_name api.example.com;
    ssl_certificate /path/to/fullchain.pem;
    ssl_certificate_key /path/to/privkey.pem;
    client_max_body_size 130m;
    location / {
        proxy_pass http://127.0.0.1:3212;
        proxy_set_header Host $host;
        proxy_set_header Authorization $http_authorization;
    }
}
```

Replace the example domain and certificate paths, validate the proxy
configuration and reload it. For a prefixed deployment, strip the prefix before
forwarding. Preserve an existing `/omr` prefix when existing clients use it;
for example `location /omr/ { proxy_pass http://127.0.0.1:3212/; }`. Keep the
configured base URL and access key consistent with the client.

In Ossia, open **Model services → Score transcription**, enable online
transcription, choose **Custom**, enter the HTTPS base URL and access key, then
save. HTTP is accepted only for loopback. The base URL must not have a trailing
slash, query or fragment.

## Verify OMR

Use a real PDF and the same base URL and key configured in the client. Do not
put the key in shell history or share it in logs.

```sh
API_URL=http://127.0.0.1:3212
read -rs -p 'API access key: ' API_TOKEN; printf '\n'
curl -fsS "$API_URL/v1/health" | jq .
curl -fsS -H "Authorization: Bearer $API_TOKEN" "$API_URL/v1/omr/capabilities" | jq .
JOB_ID=$(curl -fsS -H "Authorization: Bearer $API_TOKEN" \
  -F 'metadata={"sourceFormat":"pdf"};type=application/json' \
  -F 'file=@/absolute/path/to/score.pdf;type=application/pdf' \
  "$API_URL/v1/omr/jobs" | jq -er .jobId)
curl -fsS -H "Authorization: Bearer $API_TOKEN" "$API_URL/v1/omr/jobs/$JOB_ID" | jq .
```

Poll the last command until `state` is `done`, then download the result:

```sh
curl -fsS -H "Authorization: Bearer $API_TOKEN" \
  "$API_URL/v1/omr/jobs/$JOB_ID/result" -o result.musicxml
unset API_TOKEN
```

`/v1/capabilities` and `/v1/jobs...` remain supported for existing OMR
clients and use the same queue. Results are intermediate drafts that require
musical review. Job data is pruned after seven days or when terminal data exceeds
2 GiB; queued and running jobs are retained. Logs live in `<home>/logs` and are
removed with their jobs.

## Reuse an existing OMR data directory

Before replacing an existing service, back up its data and configuration, stop
it cleanly, and preserve its externally visible URL and token. To keep queued
and retained jobs, point `OSSIA_API_HOME` to the existing OMR home and configure
the systemd user, group and `ReadWritePaths` to access that same directory.
Do not start both services against the same directory. Install the new unit and
binary, validate the proxy and token, then start the new service and run both
the health and transcription checks above. Keep the old binary and configuration
available for rollback until verification succeeds.
