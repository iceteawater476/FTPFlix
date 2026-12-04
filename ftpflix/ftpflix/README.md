# FTPFlix

Netflix-style search + streaming UI for FTP (`ftp://user:pass@host/path/`) and HTTP directory-index servers (`http://host/Movies/`).
Scan once → index is saved in your browser → search → play (with seeking and resume).

## Run locally (works with LAN / private servers)
```bash
npm install
npm start        # http://localhost:3000
```

## Deploy to Vercel
1. Push this folder to a GitHub repo.
2. vercel.com → **Add New → Project** → import the repo → Deploy (no build settings needed).
3. **Set `ACCESS_KEY`** in Project → Settings → Environment Variables, then redeploy.
   Without it, anyone with your URL can use your deployment as a proxy to any server.

Or via CLI: `npm i -g vercel && vercel --prod`

## Important limits on Vercel
- **Your FTP must be reachable from the public internet.** Vercel's servers cannot see `192.168.x.x`, `172.16.x.x`, `10.x.x.x` or ISP-internal-only servers. For those, run it locally.
- If your server is `http://` (not https), the browser can't play it directly from an https page — which is why traffic goes through the proxy. Streaming is split into ~4 MB range chunks to fit serverless limits (change with the `CHUNK_MB` env var). Seeking works; very high-bitrate files may stutter.
- Streaming through Vercel uses your Vercel bandwidth quota. For heavy use, self-host (a $5 VPS, Raspberry Pi, or home PC + `npm start`).
- Browsers play MP4 (H.264) / WebM. MKV/AVI/HEVC/AC3 may fail → use "Copy stream link" and open in VLC.

## Env vars
| Name | Purpose |
|---|---|
| `ACCESS_KEY` | Optional but strongly recommended. UI asks for it once. |
| `CHUNK_MB` | Max bytes per stream response (default 4 on Vercel, unlimited locally). |
