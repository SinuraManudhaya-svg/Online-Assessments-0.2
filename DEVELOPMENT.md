# Development

Requires Node.js 22.13 or newer (uses the built-in `node:sqlite`). No `npm install` is needed.

```bash
DATA_DIR=/tmp/acc-dev-data ADMIN_EMAIL=admin@school.local ADMIN_PASSWORD=dev-admin-password npm start
```

Open http://localhost:3000. **Always use a separate `DATA_DIR` for development**; never point it at the school's real database.

## On GitHub
- **Codespaces:** *Code → Codespaces → Create*. `.devcontainer/` starts the server on port 3000 with a throw-away dev database and a dev-only admin login (`admin@school.local` / `dev-admin-password`). Never reuse that password anywhere real.
- **CI:** `.github/workflows/ci.yml` runs syntax checks and `npm test` on every push and pull request.
- **GitHub Pages** can host only the browser-only *demo mode* (data in the visitor's browser, no real logins, no server-side grading). It is not suitable for real exams. The real server needs a Node host.

## Layout
`server.js` (API + static files + SQLite), `public/` (pages, `css/`, `js/`, `js/pages/`), `test/` (tests).
To add a page: copy an existing `.html`, add a script in `js/pages/`, add strings to `js/i18n.js` (English), and add the link to the three nav blocks.
