# Deploying Irondune for free

> **Recommended path: client on Vercel, server on Render.** See `VERCEL.md` for the step-by-step. The GitHub Pages sections below are an alternative for the client only.

GitHub Pages can only serve static files. The game has two halves, so it needs two homes:

| Half | What it is | Where it lives (free) |
| --- | --- | --- |
| Client | The website (`client/`) | GitHub Pages |
| Server | Rooms and (soon) all battle rules, over WebSockets (`server/`) | Render free web service |

Offline "Play vs bot" needs only the client, so it works on Pages even if the server is asleep.

## 1. Put the code on GitHub
```bash
git init && git add . && git commit -m "Phase 1 foundation"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/YOUR-REPO.git
git push -u origin main
```

## 2. Deploy the server on Render (do this first, you need its URL)
1. Sign up at render.com with your GitHub account.
2. **New > Blueprint**, choose your repo. Render reads `render.yaml`.
   (Manual alternative: New > Web Service, Build `npm ci`, Start `npm run start -w server`, Health check `/health`, Instance type Free, root directory left empty.)
3. When asked for `CLIENT_ORIGIN`, enter `https://YOUR-USERNAME.github.io`.
   **Origin only: no `/repo-name`, no trailing slash.** This is the most common mistake, and the symptom is "Could not reach the game server".
4. After deploy, open `https://YOUR-SERVICE.onrender.com/health`. You should see `{"ok":true,...}`.

## 3. Deploy the client on GitHub Pages
1. Repo **Settings > Pages > Build and deployment > Source: GitHub Actions**.
2. Repo **Settings > Secrets and variables > Actions > Variables > New repository variable**:
   name `SERVER_URL`, value your Render URL, e.g. `https://irondune-server.onrender.com`
3. Push to `main` (or run the "Deploy client to GitHub Pages" workflow). The site appears at `https://YOUR-USERNAME.github.io/YOUR-REPO/`.

Why this works with a repo sub-path: `client/vite.config.ts` uses a relative base, and invite links use `?room=CODE` instead of URL paths, so Pages needs no router rewrites.

## Things that behave differently on free hosting
- **Cold starts.** Render's free service sleeps after 15 minutes with no traffic; the next request takes up to about a minute. The game shows a "waking the server" screen. Active matches send WebSocket traffic, so a game in progress will not be put to sleep. Tip: the host opens the site a minute before friends arrive.
- **No persistence.** Rooms live in server memory. A restart (Render may restart free services at any time) ends all rooms. That is fine until accounts exist; the prototype has none by design.
- **No database yet.** Do not add Render's free Postgres "just in case": it expires after 30 days.
- **HTTPS only.** Pages is HTTPS, so the server must be too (Render provides it). An `http://` server URL will be blocked by the browser.
- **Pointing at a different server without rebuilding.** In the game: Settings > Game server address.

## Local development
```bash
npm install
npm run dev          # server on :3001, client on :5173 (also reachable from your phone on the same Wi-Fi)
```
For testing from a phone, start the server with `CLIENT_ORIGIN='*'` so it accepts the LAN address.

Alternatives if Render ever stops working for you: Koyeb, Railway or Fly.io all run this server unchanged (`npm ci`, `npm run start -w server`, listen on `$PORT`); free allowances change often, so check current terms.
