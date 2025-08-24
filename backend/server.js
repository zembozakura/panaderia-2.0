import express from 'express';
import cors from 'cors';
import sqlite3 from 'sqlite3';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcrypt';
import path from 'path';
import fs from 'fs';
import PDFDocument from 'pdfkit';
import ExcelJS from 'exceljs';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(cors());
app.use(express.json());

const JWT_SECRET = process.env.JWT_SECRET || 'devsecret';

// DB
const dbFile = path.join(__dirname, 'bakery.db');
const db = new sqlite3.Database(dbFile);

// Helpers
function run(sql, params=[]) { return new Promise((resolve, reject) => db.run(sql, params, function(err){ err ? reject(err) : resolve(this); })); }
function get(sql, params=[]) { return new Promise((resolve, reject) => db.get(sql, params, (err,row)=> err?reject(err):resolve(row))); }
function all(sql, params=[]) { return new Promise((resolve, reject) => db.all(sql, params, (err,rows)=> err?reject(err):resolve(rows))); }

async function logAction(user_id, action, payload){
  await run('INSERT INTO logs(user_id, action, payload) VALUES (?,?,?)', [user_id || null, action, JSON.stringify(payload||{})]);
}

db.serialize(async ()=>{
  db.run(`CREATE TABLE IF NOT EXISTS users(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT CHECK(role IN ('admin','user')) NOT NULL
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS products(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    price_public REAL NOT NULL,
    price_reseller REAL NOT NULL,
    stock INTEGER DEFAULT 0
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS sales(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    product_id INTEGER,
    qty INTEGER NOT NULL,
    total REAL NOT NULL,
    created_at TEXT DEFAULT (datetime('now','localtime')),
    FOREIGN KEY(user_id) REFERENCES users(id),
    FOREIGN KEY(product_id) REFERENCES products(id)
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS logs(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    action TEXT,
    payload TEXT,
    created_at TEXT DEFAULT (datetime('now','localtime'))
  )`);

  // Seed
  const ucount = await get('SELECT COUNT(*) AS c FROM users');
  if(ucount.c === 0){
    const adminHash = await bcrypt.hash('admin123', 10);
    const userHash = await bcrypt.hash('cajero123', 10);
    await run('INSERT INTO users(username, password_hash, role) VALUES (?,?,?)', ['admin', adminHash, 'admin']);
    await run('INSERT INTO users(username, password_hash, role) VALUES (?,?,?)', ['user', userHash, 'user']);
    console.log('Usuarios de ejemplo: admin/admin123, user/cajero123');
  }
  const pcount = await get('SELECT COUNT(*) AS c FROM products');
  if(pcount.c === 0){
    const seed = [['Pan',1500,1200,100],['Tortitas',1400,1100,100],['Semitas',1600,1300,100],['Facturas',2000,1600,100]];
    for(const row of seed){ await run('INSERT INTO products(name, price_public, price_reseller, stock) VALUES (?,?,?,?)', row); }
    console.log('Productos iniciales cargados.');
  }
});

// Auth middleware
function auth(required=true){
  return (req, res, next) => {
    const hdr = req.headers.authorization || '';
    const token = hdr.startsWith('Bearer ') ? hdr.slice(7) : null;
    if(!token){
      if(required) return res.status(401).json({ error: 'No autorizado' });
      else return next();
    }
    try{
      const payload = jwt.verify(token, JWT_SECRET);
      req.user = payload;
      next();
    }catch(e){
      return res.status(401).json({ error: 'Token inválido' });
    }
  };
}
function onlyAdmin(req, res, next){
  if(req.user?.role !== 'admin') return res.status(403).json({ error: 'Solo admin' });
  next();
}

// Routes
app.get('/api/health', (req,res)=> res.json({ ok:true }));

app.post('/api/auth/login', async (req,res)=>{
  const { username, password } = req.body;
  const user = await get('SELECT * FROM users WHERE username = ?', [username]);
  if(!user) return res.status(401).json({ error: 'Invalid' });
  const ok = await bcrypt.compare(password, user.password_hash);
  if(!ok) return res.status(401).json({ error: 'Invalid' });
  const token = jwt.sign({ id:user.id, username:user.username, role:user.role }, JWT_SECRET, { expiresIn:'10h' });
  res.json({ token, username:user.username, role:user.role });
});

// Dashboard
app.get('/api/dashboard', auth(), async (req,res)=>{
  const today = new Date();
  const yyyy = today.getFullYear();
  const mm = String(today.getMonth()+1).padStart(2,'0');
  const dd = String(today.getDate()).padStart(2,'0');
  const date = `${yyyy}-${mm}-${dd}`;

  const todayRows = await all('SELECT * FROM sales WHERE date(created_at)=date(?)', [date]);
  const today_total = todayRows.reduce((a,r)=>a+r.total,0);
  const today_count = todayRows.length;

  const startMonth = `${yyyy}-${mm}-01`;
  const endMonth = `${yyyy}-${mm}-31`;
  const monthRows = await all('SELECT * FROM sales WHERE date(created_at) BETWEEN date(?) AND date(?)', [startMonth, endMonth]);
  const month_total = monthRows.reduce((a,r)=>a+r.total,0);
  const month_count = monthRows.length;

  const topRow = await get(`
    SELECT p.name, SUM(s.qty) as qty FROM sales s
    JOIN products p ON p.id = s.product_id
    WHERE date(s.created_at) BETWEEN date(?) AND date(?)
    GROUP BY p.name ORDER BY qty DESC LIMIT 1
  `,[startMonth, endMonth]);

  const low_stock = await all('SELECT * FROM products WHERE stock <= 10 ORDER BY stock ASC LIMIT 10');

  res.json({ today_total, today_count, month_total, month_count, top_product: topRow || null, low_stock });
});

// Products
app.get('/api/products', auth(), async (req,res)=>{
  const rows = await all('SELECT * FROM products ORDER BY id ASC');
  res.json(rows);
});

app.post('/api/products', auth(), onlyAdmin, async (req,res)=>{
  const { name, price_public, price_reseller, stock } = req.body;
  if(!name || price_public==null || price_reseller==null) return res.status(400).json({ error:'Datos incompletos' });
  const r = await run('INSERT INTO products(name, price_public, price_reseller, stock) VALUES (?,?,?,?)',
    [name, price_public, price_reseller, stock ?? 0]);
  await logAction(req.user.id, 'product.create', { id:r.lastID, name });
  const row = await get('SELECT * FROM products WHERE id = ?', [r.lastID]);
  res.json(row);
});

app.put('/api/products/:id', auth(), onlyAdmin, async (req,res)=>{
  const id = Number(req.params.id);
  const { name, price_public, price_reseller, stock } = req.body;
  await run('UPDATE products SET name=?, price_public=?, price_reseller=?, stock=? WHERE id=?',
    [name, price_public, price_reseller, stock ?? 0, id]);
  await logAction(req.user.id, 'product.update', { id, name });
  const row = await get('SELECT * FROM products WHERE id = ?', [id]);
  res.json(row);
});

app.delete('/api/products/:id', auth(), onlyAdmin, async (req,res)=>{
  const id = Number(req.params.id);
  await run('DELETE FROM products WHERE id=?', [id]);
  await logAction(req.user.id, 'product.delete', { id });
  res.json({ ok:true });
});

app.post('/api/products/:id/stock', auth(), onlyAdmin, async (req,res)=>{
  const id = Number(req.params.id);
  const { delta } = req.body;
  const p = await get('SELECT * FROM products WHERE id=?', [id]);
  if(!p) return res.status(404).json({ error:'Producto no encontrado' });
  const next = (p.stock || 0) + Number(delta || 0);
  if(next < 0) return res.status(400).json({ error:'Stock negativo' });
  await run('UPDATE products SET stock=? WHERE id=?', [ next, id ]);
  await logAction(req.user.id, 'stock.add', { id, delta });
  const row = await get('SELECT * FROM products WHERE id = ?', [id]);
  res.json(row);
});

// Sales
app.post('/api/sales', auth(), async (req,res)=>{
  const { product_id, qty, reseller } = req.body;
  const p = await get('SELECT * FROM products WHERE id=?', [product_id]);
  if(!p) return res.status(404).json({ error:'Producto no encontrado' });
  const q = Number(qty);
  if(!Number.isFinite(q) || q <= 0) return res.status(400).json({ error:'Cantidad inválida' });
  if((p.stock || 0) < q) return res.status(400).json({ error:'Stock insuficiente' });
  const price = reseller ? p.price_reseller : p.price_public;
  const total = price * q;
  await run('UPDATE products SET stock = stock - ? WHERE id=?', [q, product_id]);
  const r = await run('INSERT INTO sales(user_id, product_id, qty, total) VALUES (?,?,?,?)', [req.user.id, product_id, q, total]);
  await logAction(req.user.id, 'sale.create', { sale_id: r.lastID, product_id, qty, total, reseller });
  const sale = await get('SELECT * FROM sales WHERE id=?', [r.lastID]);
  res.json(sale);
});

// Sales by range (admin)
app.get('/api/sales', auth(), onlyAdmin, async (req,res)=>{
  const { from, to } = req.query;
  const rows = await all(`
    SELECT s.*, p.name as product_name, u.username
    FROM sales s
    JOIN products p ON p.id = s.product_id
    JOIN users u ON u.id = s.user_id
    WHERE date(s.created_at) BETWEEN date(?) AND date(?)
    ORDER BY s.created_at DESC
  `, [from, to]);
  res.json(rows);
});

// Monthly summary (kept)
app.get('/api/sales/monthly', auth(), onlyAdmin, async (req,res)=>{
  const year = Number(req.query.year);
  const month = Number(req.query.month);
  if(!year || !month) return res.status(400).json({ error:'Parámetros year y month requeridos' });
  const start = `${year}-${String(month).padStart(2,'0')}-01`;
  const end = `${year}-${String(month).padStart(2,'0')}-31`;
  const rows = await all(`
    SELECT s.*, p.name as product_name
    FROM sales s
    JOIN products p ON p.id = s.product_id
    WHERE date(s.created_at) BETWEEN date(?) AND date(?)
    ORDER BY s.created_at DESC
  `, [start, end]);
  const total = rows.reduce((acc, r)=> acc + r.total, 0);
  res.json({ total, count: rows.length, rows });
});

// Daily close for current user
app.get('/api/close/daily', auth(), async (req,res)=>{
  const today = new Date();
  const yyyy = today.getFullYear();
  const mm = String(today.getMonth()+1).padStart(2,'0');
  const dd = String(today.getDate()).padStart(2,'0');
  const date = `${yyyy}-${mm}-${dd}`;
  const rows = await all(`SELECT * FROM sales WHERE user_id=? AND date(created_at)=date(?)`, [req.user.id, date]);
  const total = rows.reduce((acc, r)=> acc + r.total, 0);
  res.json({ date, total, count: rows.length });
});

// Users admin
app.get('/api/users', auth(), onlyAdmin, async (req,res)=>{
  const rows = await all('SELECT id, username, role FROM users ORDER BY id ASC');
  res.json(rows);
});
app.post('/api/users', auth(), onlyAdmin, async (req,res)=>{
  const { username, password, role } = req.body;
  const hash = await bcrypt.hash(password, 10);
  const r = await run('INSERT INTO users(username, password_hash, role) VALUES (?,?,?)', [username, hash, role || 'user']);
  await logAction(req.user.id, 'user.create', { id:r.lastID, username, role });
  const u = await get('SELECT id, username, role FROM users WHERE id=?', [r.lastID]);
  res.json(u);
});
app.put('/api/users/:id', auth(), onlyAdmin, async (req,res)=>{
  const id = Number(req.params.id);
  const { password, role } = req.body;
  if(password){
    const hash = await bcrypt.hash(password, 10);
    await run('UPDATE users SET password_hash=? WHERE id=?', [hash, id]);
  }
  if(role){
    await run('UPDATE users SET role=? WHERE id=?', [role, id]);
  }
  await logAction(req.user.id, 'user.update', { id, role: role || undefined, password: !!password });
  const u = await get('SELECT id, username, role FROM users WHERE id=?', [id]);
  res.json(u);
});
app.delete('/api/users/:id', auth(), onlyAdmin, async (req,res)=>{
  const id = Number(req.params.id);
  await run('DELETE FROM users WHERE id=?', [id]);
  await logAction(req.user.id, 'user.delete', { id });
  res.json({ ok:true });
});

// Reports: sales PDF
app.get('/api/reports/sales.pdf', auth(), onlyAdmin, async (req,res)=>{
  const { from, to } = req.query;
  const rows = await all(`
    SELECT s.*, p.name as product_name, u.username
    FROM sales s
    JOIN products p ON p.id = s.product_id
    JOIN users u ON u.id = s.user_id
    WHERE date(s.created_at) BETWEEN date(?) AND date(?)
    ORDER BY s.created_at ASC
  `, [from, to]);
  const total = rows.reduce((a,r)=>a+r.total,0);

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'attachment; filename="ventas.pdf"');
  const doc = new PDFDocument({ margin: 40 });
  doc.pipe(res);
  doc.fontSize(18).text('Reporte de Ventas', { align:'center' });
  doc.moveDown(0.5);
  doc.fontSize(12).text(`Rango: ${from} a ${to}`);
  doc.moveDown();
  rows.forEach(r => {
    doc.text(`${r.created_at} | ${r.username} | ${r.qty}× ${r.product_name} | $${r.total.toFixed(2)}`);
  });
  doc.moveDown();
  doc.fontSize(14).text(`TOTAL: $${total.toFixed(2)}`, { align:'right' });
  doc.end();
});

// Reports: sales Excel
app.get('/api/reports/sales.xlsx', auth(), onlyAdmin, async (req,res)=>{
  const { from, to } = req.query;
  const rows = await all(`
    SELECT s.*, p.name as product_name, u.username
    FROM sales s
    JOIN products p ON p.id = s.product_id
    JOIN users u ON u.id = s.user_id
    WHERE date(s.created_at) BETWEEN date(?) AND date(?)
    ORDER BY s.created_at ASC
  `, [from, to]);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Ventas');
  ws.addRow(['Fecha', 'Usuario', 'Producto', 'Cantidad', 'Total']);
  rows.forEach(r => ws.addRow([r.created_at, r.username, r.product_name, r.qty, r.total]));
  ws.addRow([]);
  const total = rows.reduce((a,r)=>a+r.total,0);
  ws.addRow(['', '', 'TOTAL', '', total]);
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="ventas.xlsx"');
  await wb.xlsx.write(res);
  res.end();
});

// Reports: stock Excel
app.get('/api/reports/stock.xlsx', auth(), onlyAdmin, async (req,res)=>{
  const rows = await all('SELECT * FROM products ORDER BY name ASC');
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Stock');
  ws.addRow(['Producto', 'Stock', 'Precio público', 'Precio revendedor']);
  rows.forEach(p => ws.addRow([p.name, p.stock, p.price_public, p.price_reseller]));
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="stock.xlsx"');
  await wb.xlsx.write(res);
  res.end();
});

// Reports: daily PDF for current user (today)
app.get('/api/reports/daily.pdf', auth(), async (req,res)=>{
  const today = new Date();
  const yyyy = today.getFullYear();
  const mm = String(today.getMonth()+1).padStart(2,'0');
  const dd = String(today.getDate()).padStart(2,'0');
  const date = `${yyyy}-${mm}-${dd}`;

  const rows = await all(`
    SELECT s.*, p.name as product_name
    FROM sales s
    JOIN products p ON p.id = s.product_id
    WHERE s.user_id=? AND date(s.created_at)=date(?)
    ORDER BY s.created_at ASC
  `, [req.user.id, date]);
  const total = rows.reduce((a,r)=>a+r.total,0);

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', 'attachment; filename="cierre-diario.pdf"');

  const doc = new PDFDocument({ margin: 40 });
  doc.pipe(res);
  doc.fontSize(18).text('Cierre de Caja — Diario', { align:'center' });
  doc.moveDown(0.5);
  doc.fontSize(12).text(`Usuario: ${req.user.username}`);
  doc.text(`Fecha: ${date}`);
  doc.moveDown();
  rows.forEach(r => {
    doc.text(`${r.created_at} | ${r.qty}× ${r.product_name} | $${r.total.toFixed(2)}`);
  });
  doc.moveDown();
  doc.fontSize(14).text(`TOTAL: $${total.toFixed(2)}`, { align:'right' });
  doc.end();
});

// Backup DB (admin)
app.get('/api/backup', auth(), onlyAdmin, (req,res)=>{
  res.setHeader('Content-Type', 'application/octet-stream');
  res.setHeader('Content-Disposition', 'attachment; filename="bakery.db"');
  fs.createReadStream(dbFile).pipe(res);
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, ()=> console.log('✅ API PRO en http://localhost:'+PORT));
