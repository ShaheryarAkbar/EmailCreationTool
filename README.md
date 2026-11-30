# BulkMail & Number Vault

A local-first, self-hosted Windows/cross-platform web application built with **Python FastAPI**, **React + TypeScript**, and **SQLite** to manage 100+ USA phone numbers, associate each number with a real, verified email mailbox and unique secure password, and export credentials safely.

> **Compliance & Legitimacy Policy:** This tool only provisions mailboxes through email providers and self-hosted mail servers that explicitly permit automated account creation (`Mail.tm`, `Mail.gw`, self-hosted `Stalwart Mail Server`, and self-hosted `Mailcow`). It never generates fake credentials or attempts to bypass Google/Gmail registration restrictions.

---

## Cost & Infrastructure Transparency

Before setup, review the unavoidable infrastructure trade-offs between the supported provisioning backends:

| Provider | Software / API Cost | Unavoidable Domain / Infra Cost | Capabilities & Trade-offs |
| :--- | :--- | :--- | :--- |
| **Mail.tm** *(Default)* | **$0** (No API key, no credit card, no trial) | **$0** | Works immediately out of the box. Creates real internet-routable mailboxes on Mail.tm's public domains, verifies login via JWT (`/token` + `/me`), and lets you read incoming emails in the dashboard. **Limitations:** Receive-only (no outbound SMTP), shared public domains, disposable retention policies, ~8 req/sec IP rate limit. |
| **Mail.gw** | **$0** (No API key, no credit card, no trial) | **$0** | Same open Hydra REST API as Mail.tm on alternate public domains. Receive-only, temporary retention. |
| **Stalwart Mail Server** *(Self-Hosted)* | **$0** (Open-source, runs natively on Windows or Linux/Docker) | **Domain (~$10–15/yr)** + **VPS with Port 25 & PTR (~$4–6/mo)** if exposed publicly | Full permanent ownership, custom domain, outbound SMTP + IMAP/JMAP, no third-party retention limits. Requires configuring DNS (`MX`, `SPF`, `DKIM`, `DMARC`). |
| **Mailcow** *(Self-Hosted)* | **$0** (Open-source GPLv3) | **Domain (~$10–15/yr)** + **Linux VPS (~$6+/mo)** | Full self-hosted mail suite using `/api/v1/add/mailbox` and IMAP verification. |

---

## Key Features

1. **USA Phone Number Input System (100+ Records)**
   - Drag-and-drop **TXT** or **CSV** file upload, **Bulk Paste**, and **Manual Entry**.
   - Optional per-number **SMS Inbox URL**.
   - Automatic E.164 normalization (`+1XXXXXXXXXX`) and NANP validation.
   - Automatic **duplicate detection** both within uploaded files and against existing SQLite records.

2. **Legitimate Automated Provisioning & Verification**
   - Generates unique non-PII email local-parts (`us<last4>.<random10>@domain`) and high-entropy passwords (`secrets.choice`, 12–64 chars).
   - Verifies that mailbox creation actually succeeded (JWT `/token` + `/me` for Mail.tm/Mail.gw; IMAP login or JMAP auth for Stalwart/Mailcow) before marking a record `completed`.
   - Rate-limit-aware sequential bulk runner with configurable delay, pause/cancel, and one-click retry on failed records.
   - Built-in **Inbox Viewer** modal to inspect incoming messages.

3. **Dashboard & Security**
   - Protected by a local Admin Vault login (first-run setup creates your salted PBKDF2-HMAC-SHA256 admin account).
   - All mailbox passwords and self-hosted server API secrets are encrypted at rest with **Fernet** (`AES-128-CBC + HMAC-SHA256`) using an auto-generated local key in `data/master.key`.
   - Custom log redaction filter prevents passwords, tokens, and API keys from appearing in console/server logs.
   - Masked passwords in UI with per-row reveal, copy email, copy password, copy complete credentials, search/filter, and **CSV / Excel (`.xlsx`) export**.

---

## One-Click Windows Startup

### Prerequisites
- **Python 3.11+** (`python` on PATH)
- **Node.js 18+** (`npm.cmd` on PATH — only needed on first launch to build `frontend/dist`)

### Run
Double-click **`start.bat`** (or run `.\start.bat` from PowerShell / Command Prompt).

`start.bat` automatically:
1. Creates `.venv` if it does not exist.
2. Installs Python dependencies from `backend/requirements.txt`.
3. Builds the React production bundle into `frontend/dist` (if not already built).
4. Starts the FastAPI server at `http://127.0.0.1:8000` and opens your browser.

On first visit, create your local Admin username and password to unlock the dashboard.

---

## Manual Setup & Development Mode

```powershell
# 1. Create and activate venv
python -m venv .venv
.\.venv\Scripts\Activate.ps1

# 2. Install backend dependencies
pip install -r backend\requirements.txt

# 3. Install & build frontend
cd frontend
npm.cmd install
npm.cmd run build
cd ..

# 4. Start production server
cd backend
..\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --no-access-log
```

For hot-reload development, run `start-dev.bat` (FastAPI on `:8000` + Vite on `:5173`).

---

## Running Tests

```powershell
cd backend
..\.venv\Scripts\python.exe -m pytest -v
```

---

## GitHub Pages + Native Python Backend (No Docker)

1. **React Frontend on GitHub Pages (`https://shaheryarakbar.github.io/EmailCreationTool/`):**  
   A GitHub Actions workflow ([deploy-pages.yml](.github/workflows/deploy-pages.yml)) automatically builds and deploys `frontend/` to GitHub Pages.  
   In your repository on GitHub, go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
2. **Python FastAPI Backend on Render (Native Python, No Docker):**  
   Open https://render.com/deploy?repo=https://github.com/ShaheryarAkbar/EmailCreationTool, sign in with GitHub, and click **Apply** (`render.yaml` uses `runtime: python` directly).  
   Once Render gives you your backend URL (e.g. `https://bulkmail-number-vault.onrender.com`), enter it in the **Backend API URL** box on the GitHub Pages login screen (or set `VITE_API_BASE_URL` in GitHub Repo **Settings → Secrets and variables → Actions → Variables**).
   *Note:* Render's free tier sleeps after inactivity and uses ephemeral container storage unless you attach a persistent disk—export CSV/Excel backups regularly.
3. **Or Connect GitHub Pages to Your Local Windows Server:**  
   Run `start.bat` locally (`http://127.0.0.1:8000`) and keep the default `http://127.0.0.1:8000` API URL on your GitHub Pages UI.
