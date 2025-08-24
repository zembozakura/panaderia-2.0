# Panadería — PRO (Vite + Deploy)

## Backend (Render)
1) Subí el repo a GitHub.
2) Render → **Blueprint** con `render.yaml` o Web Service con `rootDir=backend`.
3) Variables: `JWT_SECRET` se genera (podés cambiarla), `PORT=4000`.

## Frontend (Vite + Netlify)
- Desarrollo local:
  ```bash
  cd frontend
  npm install
  npm run dev
  # abre http://localhost:5173 (proxy /api → http://localhost:4000)
  ```
- Build y deploy:
  - **Opción Proxy Netlify (recomendada):**
    - En `frontend/.env` poné: `VITE_API_BASE=/api`
    - En `netlify.toml` reemplazá `https://TU_BACKEND_RENDER.onrender.com` por tu URL real.
    - Netlify construirá con `npm ci && npm run build` y publicará `frontend/dist`.
  - **Opción Directa (sin proxy):**
    - En `frontend/.env` poné: `VITE_API_BASE=https://tu-backend.onrender.com/api`
    - Quitá el bloque `[[redirects]]` de `netlify.toml` si no lo usás.

## Dominio propio + HTTPS
- **Netlify:** en Site Settings → **Domain management** → Add domain → apunta tu dominio con registros DNS (CNAME a tu sitio). HTTPS se activa con **Let's Encrypt** automático.
- **Render (backend):** queda bajo HTTPS por defecto. Si deseas dominio propio en el backend, usa Render Custom Domains y apunta un CNAME. Luego actualizá `VITE_API_BASE` o el redirect.

## Usuarios demo
- admin / admin123
- user / cajero123

## Endpoints útiles
- `GET /api/health` → `{ ok: true }`
- Reportes: `/api/reports/sales.pdf|xlsx?from=YYYY-MM-DD&to=YYYY-MM-DD`
- Backup: `/api/backup` (solo admin)
