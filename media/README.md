# SilkRail — Submission Media & Proofs

Central GitHub folder for all **CKBoost Hackathon submission media** (screenshots, market research visuals, architecture diagrams, demo clips, and live CKB Testnet / Fiber Network proofs), kept in GitHub so shareable proof links can be pasted directly into CKBoost submission fields without uploading images into the form.

> **Base GitHub Media URL:** `https://github.com/cap-blurr/silkrail-ckb-fiber/tree/main/media`

---

## Directory Structure

| Folder | Purpose | Direct GitHub Link |
|---|---|---|
| [`media/research/`](./research/) | Market research charts, TAM/SAM/SOM visuals, anonymized Nairobi/Mombasa importer discovery notes | `https://github.com/cap-blurr/silkrail-ckb-fiber/tree/main/media/research` |
| [`media/screenshots/`](./screenshots/) | UI screenshots across `/merchant`, `/exporter`, `/investor`, SAFE 1039/0110 PDF export, and Protocol X-Ray | `https://github.com/cap-blurr/silkrail-ckb-fiber/tree/main/media/screenshots` |
| [`media/diagrams/`](./diagrams/) | Architecture diagrams, sequence flows, and closed-loop protocol visuals | `https://github.com/cap-blurr/silkrail-ckb-fiber/tree/main/media/diagrams` |
| [`media/proofs/`](./proofs/) | CKB Testnet Explorer proofs, Fiber `v0.10.1` Hold Invoice / micro-coupon logs, `ckb-testtool` 12/12 outputs | `https://github.com/cap-blurr/silkrail-ckb-fiber/tree/main/media/proofs` |
| [`media/demos/`](./demos/) | Demo GIFs, short walkthrough clips (`< 25 MB`), pitch deck PDFs, or external video links | `https://github.com/cap-blurr/silkrail-ckb-fiber/tree/main/media/demos` |

---

## Featured Architecture Diagram

![SilkRail Closed-Loop Architecture](../docs/architecture.jpg)

- **Shareable GitHub Link:** `https://github.com/cap-blurr/silkrail-ckb-fiber/blob/main/docs/architecture.jpg`

---

## How to Upload New Media & Grab CKBoost Links

### Option A — Upload Directly on GitHub Web UI (Fastest)
1. Open the target folder on GitHub (for example, `https://github.com/cap-blurr/silkrail-ckb-fiber/tree/main/media/research`).
2. Click **Add file → Upload files**, drag and drop your PNG/JPG/PDF/GIF files, and click **Commit changes**.
3. Open the uploaded file on GitHub and copy its browser URL (e.g. `https://github.com/cap-blurr/silkrail-ckb-fiber/blob/main/media/research/<filename>.png`) to paste directly into the CKBoost quest form.

### Option B — Push Locally via Git
```bash
# Copy your files into the matching subfolder under media/
git add media/
git commit -m "docs(media): add hackathon screenshots and proof visuals"
git push origin main
```

> **Tip on file size:** Keep individual images/GIFs under **10–25 MB** for fast GitHub browser rendering. For longer HD walkthrough videos (`> 25 MB`), upload to YouTube/Loom/Drive and link the video URL here inside `media/demos/`.
