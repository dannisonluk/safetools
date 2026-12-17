<div align="center">
  <img src="public/logo.png" alt="Safetools" width="72" height="72" />
  <h1>Safetools</h1>
  <p><strong>Privacy-first browser tools for images and PDFs.</strong></p>
</div>

---

Safetools is a collection of single-purpose web tools that process files **entirely in your browser**. There is no backend, no upload, no storage, no tracking, and no AI training on your data. Every file stays on your device.

## Tools

| Tool           | Route             | What it does                                                                                         |
| -------------- | ----------------- | ---------------------------------------------------------------------------------------------------- |
| InstaSquare    | `/instasquare`    | Crop, colour-fill, blur-fill or stitch images into square photos, with local preview and PNG export. |
| CombinePDF     | `/combinepdf`     | Merge multiple PDFs into one; drag or use arrow buttons to reorder files before export.              |
| Everything2PDF | `/everything2pdf` | Mix images and PDFs into a single PDF, with per-image page-size options.                             |
| PDF Slicer     | `/pdfslicer`      | Select page ranges and extract complete pages into a new PDF at their original size and quality.     |
| PDF Redactor   | `/pdfredactor`    | Draw black boxes on PDF pages and export a flattened PDF with the redactions permanently burned in.  |

Each tool has its own landing page; InstaSquare also includes a how-to-use guide, and privacy details are available from the navigation and footer.

## Getting started

Requirements: **Node.js 20.9+** and npm.

```bash
npm install
npm run dev
```

Open <http://localhost:3000>.

## Commands

| Command         | Description                                  |
| --------------- | -------------------------------------------- |
| `npm run dev`   | Start the development server with Turbopack. |
| `npm run build` | Create a production build.                   |
| `npm run start` | Serve the production build.                  |
| `npm run lint`  | Run ESLint.                                  |
| `npm test`      | Run the Vitest suite (63 tests).             |

No environment variables, database, API keys or external services are required. A standard Node.js host that can run `next start` is sufficient.

## Project structure

```text
app/                     App Router routes, root layout, global styles
  instasquare/           Landing, editor, guide and privacy routes
  combinepdf/            Landing, combiner and privacy routes
  everything2pdf/        PDF converter route
  pdfslicer/             PDF slicer route
  pdfredactor/           PDF redactor route
  icon.png               Favicon (generated from the brand logo)
  apple-icon.png         Apple touch icon
components/              Shared UI plus one folder per tool
  Navigation.tsx         Single global navigation
  Footer.tsx             Global footer with tool and privacy links
  MotionProvider.tsx     Honours prefers-reduced-motion
utils/                   Client-side processing logic, one folder per tool
  shared/                Input limits, file-type helpers, colour validation
proxy.ts                 Per-request CSP nonce and security headers
next.config.ts           Static response headers and Next.js config
public/logo.png          Brand logo used in the header, hero and footer
```

## Privacy and security design

- **Local-only processing.** PDFs and images are parsed with `@cantoo/pdf-lib` and `pdfjs-dist`; no network or persistent storage API is used. A regression test scans all app source files and fails if `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon`, `localStorage`, `sessionStorage`, `indexedDB`, `document.cookie`, `innerHTML`, `dangerouslySetInnerHTML`, `document.write`, `eval` or `new Function` appear.
- **Strict CSP.** `proxy.ts` generates a fresh nonce per request and serves `script-src 'self' 'nonce-…' 'strict-dynamic'`. `style-src` keeps `'unsafe-inline'` because React inline styles cannot carry a nonce. Nonces force dynamic rendering; this is an intentional trade-off.
- **Hardened headers.** `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy`, `COOP`, `CORP`, HSTS, `X-Permitted-Cross-Domain-Policies`, and `X-Powered-By` disabled.
- **Input limits.** 100 MB per file, 50 files per batch, 500 pages per PDF, 1000 total output pages, 50 MP / 16,384 px per image side. Limits are checked in both the UI and the processing utilities so a malformed or oversized file cannot freeze the tab.
- **Redaction.** The output PDF is rebuilt from flattened page images with black boxes painted onto the canvas; the source document, its text objects, annotations, attachments and identifying metadata are never copied into the result. `pdf.js` runs with `isEvalSupported: false`.
- **Accessibility.** Semantic headings and landmarks, keyboard-operable file controls, visible focus rings, sufficient contrast, and reduced-motion support.

## Tests

`npm test` covers the security-critical invariants:

- `redactPdf` output contains no extractable text and no source metadata, and black boxes are clamped/rounded outwards.
- Page-range parsing, including ranges, reversed ranges, open-ended ranges, invalid tokens and out-of-range pages.
- Input-limit validators and the merge functions' page/file limits.
- The privacy tripwire described above plus assertions on the CSP configuration.

## Tech stack

Next.js 16 (App Router, Turbopack) · React 19 · TypeScript · Tailwind CSS v4 · Geist fonts · framer-motion · dnd-kit · @cantoo/pdf-lib · pdfjs-dist · Vitest · ESLint 9

## Design

Flat, single-accent interface: `#0066DF` on black and white/gray text, with no gradients or glow effects. The brand mark in `public/logo.png` is also used as the favicon and apple-touch icon.
