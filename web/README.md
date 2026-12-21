# NEO Web — early experimental port

This branch uses NEO 2.0.2's actual desktop HTML, CSS and JavaScript renderer in the browser. The Node HTTPS server supplies the equivalent of the Electron preload API. There is no Electron, remote desktop, VNC or virtual display in the container.

The separate data directory `/DATA/AppData/neo-web` contains `library/` in NEO's plain-file format and the locally generated TLS certificate in `tls/`. Do not point this build at your only manuscript library. Back up the entire directory separately. The backend preserves chapter conflicts, atomic file writes, previous chapter/JSON copies, snapshots and a recoverable `Trash/` folder. This is a **single active writing session** beta, not a simultaneous collaborative editor. Close the other tab and allow the 45-second lease to expire before switching devices.

## ZimaOS

From the repository root, build locally:

```sh
docker build -f web/Dockerfile -t neo-web:2.0.2-alpha .
```

In ZimaOS Custom Install, import `web/compose.yaml`, replace the placeholder password with a unique strong one, then install. Open https://zima.lan:8096. The default certificate is self-signed; use a trusted certificate or local private network only. Do not expose this alpha to the public internet. The username and password are configured on the server, not in the repository. The web edition leaves the existing ZimaOS noVNC deployment untouched.

## Status

The original desktop editor, shelf, chapter and note storage, snapshots, basic desktop-style browser menus, Greek localization, cover file upload, basic text/Markdown and Word text import, browser file downloads (TXT/HTML/Markdown/DOCX/EPUB), and Hunspell browser worker are wired up. Word importing in this first port does not preserve all original styling and chapter detection. PDF/KDP printing, AI cover generation, emailing, updates, operating-system-only functions, full automatic library archives, and browser compatibility beyond the tested Chromium smoke test are not implemented or validated here. The browser test is intentionally scoped to the first-run wizard, creating a manuscript, entering Greek text, storing it and reopening it after reload.

Original project and assets: Hugh Howey and contributors, MIT license. This is a separate community experiment.
