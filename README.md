# Folio E-Reader

A minimalist, distraction-free, self-hosted web e-reader for **EPUB**, **PDF**, **CBZ**, **TXT**, and **Markdown** — featuring direct **Google Drive cloud reading** (without downloading), full-page translation, Bionic Reading, Read Aloud (TTS), highlights & notes, reading stats, and hierarchical folders.

> Zero paid AI API keys required. Runs locally in your browser via IndexedDB, with an optional zero-dependency Node.js backend for Google Drive Service Account access.

---

## Feature Walkthrough

### 1. Home Dashboard (Local & Cloud Library)

Start from a clean dashboard that separates your **Local books** (stored offline in IndexedDB) from your **Cloud (Drive)** library, with quick access to import books, launch a built-in sample, switch the UI language (**EN / ES / PT**), view reading statistics, export backups, or toggle dark mode.

![Folio Home Dashboard showing Local books and Cloud Drive tabs](images/Dashboard.png)

---

### 2. Try Instantly with the Built-In Sample Book

Not ready to upload your own files? Load the included **Don Quijote de la Mancha** sample EPUB in one click—complete with custom cover art, chapters, and formatting—or drag and drop your own `.epub`, `.pdf`, `.cbz`, `.txt`, or `.md` files straight into the library.

![Library showing the Don Quijote sample book](images/Sample-Book.png)

---

### 3. Distraction-Free Reading View

Open any book into a focused reading canvas with clean typography, chapter header, bottom progress scrubber with chapter/book ETA, and quick toolbar actions for table of contents, bookmarks, in-book search (`Ctrl+F`), translation, Read Aloud, typography settings, and fullscreen mode.

![Clean EPUB reading page](images/Read-page.png)

---

### 4. Full-Page Translation Options

Translate any EPUB chapter or PDF page directly inside the reader—no paid API keys needed. Pick source and target languages, switch between **Replace** (clean translated view) and **Bilingual** (side-by-side original + translation), or enable **Translate on chapter change** to keep reading seamlessly across chapters.

![Translate full page popover options](images/translate-option.png)

---

### 5. Live Translated Reading

Translation updates the page in place while preserving layout and formatting. An active language badge (e.g., `EN`) appears in the header, and you can revert to the original text anytime with a single click on **Show original**.

![Translated book page rendered in place](images/translated.png)

---

### 6. Typography, Themes & Assisted Reading

Customize the reading experience to your eyes and preferences:
- **Themes**: Light, Sepia, Dark, and OLED Night.
- **Layout**: Paginated (`1 page` / `2 pages` spread) or vertical Scroll.
- **Typography**: Original publisher font or 5 curated webfonts (`Literata`, `Lora`, `Merriweather`, `Inter`, `Atkinson`), adjustable font size (`75%–200%`), line spacing, margins, and alignment (`Original`, `Left`, `Justified`).
- **Assisted Reading**: Toggle **Bionic Reading** (bold word prefixes) and **Focus ruler** (guided reading bar controlled via mouse or `Alt + ↑ / ↓`).
- **Inline Language Switcher**: Change the interface language (`Español`, `English`, `Português`) right from the reader popover.

![Typography, themes, Bionic Reading, Focus ruler, and language options](images/Text-options.png)

---

### 7. Read Aloud (Text-to-Speech)

Turn any book or PDF into an audiobook with the floating **Read Aloud** player:
- Highlights the active sentence as it speaks and automatically advances across pages and chapters.
- Adjust playback speed, voice pitch, system or natural/online voices (with voice preview), and set a sleep timer (`10m–60m` or `End of chapter`).

![Read Aloud floating TTS bar with active sentence highlight](images/read-at-laud.png)

---

### 8. Automatic Reading Progress Tracking

Close a book whenever you want and pick up right where you left off. Library cards automatically track and display your reading percentage, progress bar, and last-read timestamp—**both for local offline books and books read directly from Google Drive**.

![Book card tracking reading progress at 50 percent](images/track-progress.png)

---

### 9. Organize with Folders, Subfolders & Favorites

Keep large libraries organized with status filters (**All**, **Favorites**, **Reading**, **To read**, **Finished**, **No folder**) and a **hierarchical folder explorer** supporting nested paths (such as `IT / Programming` or `English / Grammar`). Drag and drop books directly onto folders, browse recursively or by single folder, and rename or reorganize folders anytime.

![Status filter pills and nested Folders and Subfolders explorer](images/Folder-SubFolder-Favorites.png)

---

## More Built-In Capabilities

- **Direct Google Drive Cloud Reading (No Download Needed)**: Open EPUB, PDF, CBZ, TXT, or Markdown files straight from Google Drive into RAM (`Read from cloud`) without adding copies to **Local books** or consuming IndexedDB quota. Bookmarks, highlights, notes, and reading progress stay preserved, with one-click **Save offline** whenever you want a permanent local copy.
- **Multi-Format Support Beyond EPUB**:
  - **PDF**: HiDPI canvas rendering, zoom controls, Sepia/Dark filters, outline TOC, full-text search, Read Aloud, and page translation.
  - **CBZ Comics & Manga**: Single-page, two-page spread, and vertical Webtoon layouts, plus Left-to-Right / Manga Right-to-Left direction and zoom lightbox.
  - **TXT & Markdown**: Parsed and converted into structured multi-chapter EPUBs in memory.
- **Highlights, Notes, Bookmarks & Dictionary**: Select any passage to look up definitions, translate snippets, highlight in 4 colors (`yellow`, `green`, `blue`, `pink`), attach notes, and export annotations to **Markdown**, **Obsidian**, or **Anki CSV**.
- **Reading Stats & Daily Goals**: Monitor daily reading minutes, streaks, WPM reading speed, and a 14-day activity chart.
- **Portable Backups & Offline PWA**: Export/restore lightweight metadata backups (`.json`) or full library archives (`.zip`) across browsers, or install Folio as an offline-capable PWA.

---

## Tech Stack

- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4, `lucide-react`
- **Book Engines**: `epubjs` (EPUB), `pdfjs-dist` (PDF), `jszip` (CBZ, EPUB generation, `.zip` backups)
- **Persistence**: `dexie` (IndexedDB) + `localStorage` (settings, cloud progress, UI language)
- **Cloud API Proxy**: Zero-dependency Node.js 24 backend (`server/index.mjs`, `server/driveAuth.mjs`)
- **Testing & Deployment**: Vitest + jsdom, Nginx (`1.27-alpine`), Docker Compose

---

## Quick Start

### 1. Self-Hosting with Docker Compose (Recommended)

Docker Compose runs two containers:
- `folio`: Nginx serving the built web app, PDF worker `.mjs` bundles, PWA assets, and reverse-proxying `/api/drive/*`.
- `folio-drive-api`: Internal Node 24 Service Account proxy for Google Drive (optional).

```bash
git clone https://github.com/mjalaf/Folio-ereader.git
cd Folio-ereader

# Optional: directory for Google Drive Service Account key
mkdir -p secrets

# Build and start containers (defaults to port 8085)
docker compose up -d --build
```

Open `http://localhost:8085` (or override the port with `FOLIO_PORT=8080 docker compose up -d --build`).

### 2. Local Development & Tests

```bash
npm install

# Terminal 1: Vite dev server (proxies /api/drive -> http://127.0.0.1:3001)
npm run dev

# Terminal 2 (optional): Google Drive Service Account backend
npm run drive-api
```

Run tests and production build:

```bash
npm test          # Vitest test suite
npm run build     # Type-check with tsc -b and bundle to dist/
```

---

## Optional: Google Drive Setup

Folio supports two free ways to connect Google Drive:

### Option A: Service Account (Works on LAN & Plain HTTP)

Best for home servers/NAS where Google OAuth rejects private LAN HTTP origins.

1. Enable the **Google Drive API** in [Google Cloud Console](https://console.cloud.google.com/).
2. Create a **Service Account**, generate a JSON key, and save it at:
   ```text
   secrets/google-sa.json
   ```
   *(Never commit credentials; `secrets/` and `*-service-account*.json` are excluded in [`.gitignore`](.gitignore) and [`.dockerignore`](.dockerignore).)*
3. Share your Google Drive books folder with the service account's `client_email`. Subfolders are scanned recursively up to 8 levels deep.
4. Restart Docker Compose (`docker compose up -d`). Folio automatically links your shared folder in the **Cloud (Drive)** tab.

> **Note for personal `@gmail.com` accounts:** Service accounts have zero storage quota when uploading into personal shared folders, so **reading directly from Drive, browsing folders, and downloading offline work cleanly**, while in-app uploads require a Google Workspace Shared Drive or Option B (Browser OAuth). You can add/organize books in Google Drive and click **Refresh** in Folio.

### Option B: Browser OAuth (Client ID)

When hosting on `http://localhost` or `https://your-domain`:
1. Create an **OAuth 2.0 Web Client ID** in Google Cloud Console with your origin in **Authorized JavaScript origins**.
2. Open **Google Drive** settings in Folio and enter your Client ID (or pass `VITE_GOOGLE_CLIENT_ID` at build time).

### Server API Endpoints (`server/index.mjs`)

| Method & Route | Description |
| :--- | :--- |
| `GET /api/drive/status` | Reports Service Account status (`configured`, `clientEmail`). |
| `GET /api/drive/folders` | Lists shared folders, Shared Drives, or subfolders (`?parentId=...&q=...`). |
| `GET /api/drive/folder-info` | Validates and returns metadata for a folder ID. |
| `GET /api/drive/file-info` | Returns metadata (`id`, `name`, `size`, `mimeType`) for reload-safe `#/cloud/<id>` links. |
| `GET /api/drive/books` | Recursively lists folders and supported books (`EPUB`, `PDF`, `CBZ`, `TXT`, `MD`). |
| `GET /api/drive/download/:fileId` | Streams a book directly from Google Drive to the browser. |
| `POST /api/drive/upload` | Uploads books with relative subfolder paths into Shared Drives (up to 250 MB). |

---

## Project Structure

```text
folio-ereader/
├── Dockerfile                # Multi-stage Vite build + Nginx 1.27 runtime
├── Dockerfile.api            # Node 24 Alpine container for /api/drive/*
├── docker-compose.yml        # folio (:8085) + folio-drive-api (:3001)
├── nginx.conf                # SPA routing, .mjs MIME headers, /api/drive proxy
├── public/                   # PWA manifest, icons, service worker (sw.js)
├── server/
│   ├── driveAuth.mjs         # Zero-dependency RS256 JWT auth & token cache
│   └── index.mjs             # Google Drive Service Account proxy
├── src/
│   ├── components/
│   │   ├── library/          # Dashboard, Cloud Explorer, Folder Explorer, Stats, Backup, Drive modal
│   │   └── reader/           # EPUB/TXT/MD, PDF & CBZ readers, Appearance, Translate, TTS player
│   ├── db/                   # Dexie v3 IndexedDB schema & local/cloud unified repository
│   ├── hooks/                # useLibrary, useCloudLibrary, useReaderSettings, useReadingTracker, useTextToSpeech
│   ├── lib/                  # Format parsers, cloudReader, cloudTree, folderTree, pageTranslator, i18n, tests
│   └── types/                # TypeScript domain models
└── images/                   # Walkthrough screenshots
```

---

## Privacy & Security

- **Local-First by Default**: Offline books, highlights, notes, folders, and reading sessions live in your browser's IndexedDB.
- **Secret Isolation**: Service account credentials are only mounted read-only from `./secrets` into `folio-drive-api` at runtime and ignored by Git and Docker builds.

---

## License

This project is licensed under the [MIT License](LICENSE).

