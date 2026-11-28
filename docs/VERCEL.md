# Deploy with Vercel (client) + Render (server)

The website goes on Vercel. The game server goes on Render. Do the server first.

Why not the server on Vercel too? Vercel Functions now accept WebSockets (public beta), but connections are pinned to one instance, are closed after a maximum duration (roughly 5 minutes in tests), and instances do not share memory. This game keeps rooms and matches in server memory, so a dropped connection or a second instance would break matches. A normal always-on Node process is the right fit.

## Step 1. Push to GitHub
```bash
git init && git add . && git commit -m "Phase 1 foundation"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/YOUR-REPO.git
git push -u origin main
```

## Step 2. Server on Render
1. render.com > sign in with GitHub.
2. New > Blueprint > pick your repo (it reads `render.yaml`). Skip the value for CLIENT_ORIGIN for now if it lets you, or put a placeholder.
3. Deploy. Copy the URL, e.g. `https://irondune-server.onrender.com`.
4. Open `<that URL>/health`. Expect `{"ok":true,"rooms":0}`.

## Step 3. Client on Vercel
1. vercel.com > Add New > Project > import the same repo.
2. Leave **Root Directory** empty (the repo root). `vercel.json` already sets install, build and output.
3. Open **Environment Variables** and add `VITE_SERVER_URL` = your Render URL (no trailing slash).
4. Deploy. You get `https://YOUR-PROJECT.vercel.app`.

## Step 4. Tell the server to trust the site
Render > your service > Environment > set
`CLIENT_ORIGIN` = `https://YOUR-PROJECT.vercel.app`
(origin only, no path, no trailing slash). To allow a custom domain too: comma separate them.
Render redeploys automatically.

## Step 5. Test
Open the Vercel URL. Press "Play vs bot" (works instantly). Then "Create room"; the first online action may take up to a minute while Render wakes up.

## Troubleshooting
| Symptom | Cause and fix |
| --- | --- |
| "Could not reach the game server" | `CLIENT_ORIGIN` wrong or missing; or `VITE_SERVER_URL` was added after the build (redeploy on Vercel); or the server is still waking. |
| Create/Join works locally, not online | Site is https, server URL must be https too. |
| Changed `VITE_SERVER_URL` but nothing changed | It is baked in at build time: Vercel > Deployments > Redeploy. Or type the address in the game's Settings screen to test instantly. |
| Preview deployments cannot connect | Their URLs differ from `CLIENT_ORIGIN`. Add them, or temporarily use `*` while testing. |
