# Panadería — Gestión PRO (React + Express + SQLite + JWT + PDF/Excel)

## Novedades
- **Dashboard**: ventas del día/mes, top producto, stock crítico.
- **Reportes**: exportación a **PDF/Excel** con rango de fechas.
- **Cierre diario** (PDF) por usuario.
- **Gestión de usuarios** (alta/baja/cambio de contraseña y rol).
- **Logs** de acciones.
- **Backup de BD** con un clic.
- Productos iniciales: **Pan, Tortitas, Semitas, Facturas** (sin imágenes).

## Usuarios demo
- Admin: `admin / admin123`
- Usuario: `user / cajero123`

## Puesta en marcha
1) Backend
```bash
cd backend
npm install
npm start
# API en http://localhost:4000
```
> Variables: `JWT_SECRET` (opcional). La BD `bakery.db` se crea automáticamente con datos de ejemplo.

2) Frontend (estático, sin npm)
```bash
cd frontend
# Python
python -m http.server 5173
# o Node
npm -g install http-server
http-server -p 5173
# Abrir http://localhost:5173
```

## Endpoints principales
- Auth: `POST /api/auth/login`
- Dashboard: `GET /api/dashboard`
- Productos: `GET/POST/PUT/DELETE /api/products`, `POST /api/products/:id/stock`
- Ventas: `POST /api/sales`, `GET /api/sales?from=YYYY-MM-DD&to=YYYY-MM-DD` (admin)
- Cierre diario: `GET /api/close/daily` (usuario logueado)
- Reportes:
  - `GET /api/reports/sales.pdf?from&to` (admin)
  - `GET /api/reports/sales.xlsx?from&to` (admin)
  - `GET /api/reports/stock.xlsx` (admin)
  - `GET /api/reports/daily.pdf` (auth)
- Backup: `GET /api/backup` (admin)

## Notas
- Los informes PDF se generan con **pdfkit** y Excel con **exceljs**.
- Los **logs** viven en la tabla `logs`.
