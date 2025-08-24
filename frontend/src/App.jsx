import React, { useEffect, useState } from 'react'

const API = import.meta.env.VITE_API_BASE || '/api';

async function api(path, { method='GET', body, token } = {}){
  const res = await fetch(API + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { 'Authorization': 'Bearer ' + token } : {})
    },
    body: body ? JSON.stringify(body) : undefined
  });
  if(!res.ok){
    const text = await res.text();
    throw new Error(text || 'Error de red');
  }
  const ct = res.headers.get('content-type') || '';
  if(ct.includes('application/json')) return res.json();
  return res.blob();
}
function saveBlob(blob, filename){
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

function useAuth(){
  const [user, setUser] = useState(()=>{
    const raw = localStorage.getItem('auth');
    return raw ? JSON.parse(raw) : null;
  });
  function login(u){ localStorage.setItem('auth', JSON.stringify(u)); setUser(u); }
  function logout(){ localStorage.removeItem('auth'); setUser(null); }
  return { user, login, logout };
}

function Login({ onLogin }){
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('admin123');
  const [error, setError] = useState(null);
  async function submit(e){
    e.preventDefault(); setError(null);
    try{
      const data = await api('/auth/login', { method:'POST', body:{ username, password } });
      onLogin(data);
    }catch(err){ setError('Credenciales inválidas'); }
  }
  return (
    <div className="card" style={{maxWidth:420, margin:'40px auto'}}>
      <h2>Iniciar sesión</h2>
      <form onSubmit={submit}>
        <div className="section">
          <label>Usuario</label>
          <input className="input" value={username} onChange={e=>setUsername(e.target.value)} />
        </div>
        <div className="section">
          <label>Contraseña</label>
          <input type="password" className="input" value={password} onChange={e=>setPassword(e.target.value)} />
        </div>
        {error && <p className="error">{error}</p>}
        <button className="btn primary" type="submit">Entrar</button>
      </form>
      <p className="notice" style={{marginTop:10}}>Demo: admin/admin123 · user/cajero123</p>
    </div>
  );
}

function Header({ user, onLogout, setView }){
  return (
    <header className="header">
      <div className="container header-inner">
        <h1>🥖 Panadería — PRO</h1>
        <div className="row">
          <button className="btn" onClick={()=>setView('dashboard')}>Dashboard</button>
          {user.role==='admin' && <button className="btn" onClick={()=>setView('admin')}>Admin</button>}
          <button className="btn" onClick={()=>setView('venta')}>Venta / Cierre</button>
          {user.role==='admin' && <button className="btn" onClick={()=>setView('reportes')}>Reportes</button>}
          {user.role==='admin' && <button className="btn" onClick={()=>setView('usuarios')}>Usuarios</button>}
          <span className="badge">Sesión: {user.username} ({user.role})</span>
          <button className="btn" onClick={onLogout}>Salir</button>
        </div>
      </div>
    </header>
  );
}

function Dashboard({ token }){
  const [data, setData] = useState(null);
  useEffect(()=>{ api('/dashboard', { token }).then(setData); },[]);
  if(!data) return <div className="container"><div className="card">Cargando...</div></div>;
  return (
    <div className="container grid" style={{marginTop:14}}>
      <div className="card kpi">
        <span className="tag">Hoy</span>
        <span className="big">${data.today_total.toFixed(2)}</span>
        <span className="muted">{data.today_count} ventas</span>
      </div>
      <div className="card kpi">
        <span className="tag">Mes</span>
        <span className="big">${data.month_total.toFixed(2)}</span>
        <span className="muted">{data.month_count} ventas</span>
      </div>
      <div className="card">
        <h3>Top producto del mes</h3>
        {data.top_product ? <p>{data.top_product.name} — {data.top_product.qty} u.</p> : <p>Sin datos.</p>}
      </div>
      <div className="card">
        <h3>Stock crítico</h3>
        <ul>
          {data.low_stock.length ? data.low_stock.map(p => <li key={p.id}>{p.name}: {p.stock}</li>) : <li>Todo OK</li>}
        </ul>
      </div>
    </div>
  );
}

function AdminPanel({ token }){
  const [products, setProducts] = useState([]);
  const [name, setName] = useState('Pan');
  const [pricePublic, setPricePublic] = useState(1500);
  const [priceReseller, setPriceReseller] = useState(1200);
  const [stock, setStock] = useState(50);
  async function load(){ setProducts(await api('/products', { token })); }
  useEffect(()=>{ load(); },[]);
  async function addProduct(e){
    e.preventDefault();
    await api('/products', { method:'POST', token, body:{ name, price_public:Number(pricePublic), price_reseller:Number(priceReseller), stock:Number(stock) } });
    setName(''); setPricePublic(0); setPriceReseller(0); setStock(0);
    load();
  }
  async function updateProduct(p, field, value){
    const body = { ...p, [field]: value };
    await api(`/products/${p.id}`, { method:'PUT', token, body });
    load();
  }
  async function deleteProduct(p){
    if(!confirm('¿Eliminar producto?')) return;
    await api(`/products/${p.id}`, { method:'DELETE', token });
    load();
  }
  async function addStock(p){
    const delta = Number(prompt('¿Cuánta mercadería agregar?', '10'));
    if(!Number.isFinite(delta)) return;
    await api(`/products/${p.id}/stock`, { method:'POST', token, body:{ delta } });
    load();
  }
  return (
    <div className="container" style={{marginTop:14}}>
      <div className="card">
        <h2>Productos</h2>
        <form onSubmit={addProduct} className="grid" style={{gridTemplateColumns:'1fr 1fr 1fr 1fr auto', gap:8}}>
          <input className="input" placeholder="Nombre" value={name} onChange={e=>setName(e.target.value)} />
          <input className="input" type="number" placeholder="Precio público" value={pricePublic} onChange={e=>setPricePublic(e.target.value)} />
          <input className="input" type="number" placeholder="Precio revendedor" value={priceReseller} onChange={e=>setPriceReseller(e.target.value)} />
          <input className="input" type="number" placeholder="Stock" value={stock} onChange={e=>setStock(e.target.value)} />
          <button className="btn primary" type="submit">Agregar</button>
        </form>
        <table className="table">
          <thead><tr><th>Nombre</th><th>Precio público</th><th>Precio revendedor</th><th>Stock</th><th>Acciones</th></tr></thead>
          <tbody>
            {products.map(p => (
              <tr key={p.id}>
                <td>{p.name}</td>
                <td><input type="number" className="input" value={p.price_public} onChange={e=>updateProduct(p, 'price_public', Number(e.target.value))} /></td>
                <td><input type="number" className="input" value={p.price_reseller} onChange={e=>updateProduct(p, 'price_reseller', Number(e.target.value))} /></td>
                <td>{p.stock}</td>
                <td className="row">
                  <button className="btn" onClick={()=>addStock(p)}>Agregar mercadería</button>
                  <button className="btn danger" onClick={()=>deleteProduct(p)}>Eliminar</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function UserPanel({ token }){
  const [products, setProducts] = useState([]);
  const [productId, setProductId] = useState('');
  const [qty, setQty] = useState(1);
  const [reseller, setReseller] = useState(false);
  const [msg, setMsg] = useState('');
  const [daily, setDaily] = useState(null);
  async function load(){
    setProducts(await api('/products', { token }));
    setDaily(await api('/close/daily', { token }));
  }
  useEffect(()=>{ load(); },[]);
  async function sell(e){
    e.preventDefault();
    setMsg('');
    await api('/sales', { method:'POST', token, body:{ product_id:Number(productId), qty:Number(qty), reseller:Boolean(reseller) } });
    setMsg('Venta registrada ✅');
    setQty(1); setProductId('');
    await load();
  }
  async function exportDailyPDF(){
    const blob = await api('/reports/daily.pdf', { token });
    saveBlob(blob, 'cierre-diario.pdf');
  }
  return (
    <div className="container grid" style={{marginTop:14}}>
      <div className="card">
        <h2>Registrar venta</h2>
        <form onSubmit={sell} className="grid" style={{gridTemplateColumns:'2fr 1fr 1fr 1fr auto', gap:8}}>
          <select className="input" value={productId} onChange={e=>setProductId(e.target.value)} required>
            <option value="" disabled>Producto</option>
            {products.map(p => <option key={p.id} value={p.id}>{p.name} — Stock: {p.stock}</option>)}
          </select>
          <input type="number" className="input" value={qty} min="1" onChange={e=>setQty(e.target.value)} />
          <label className="row"><input type="checkbox" checked={reseller} onChange={e=>setReseller(e.target.checked)} /> Revendedor</label>
          <button className="btn primary" type="submit">Vender</button>
        </form>
        {msg && <p className="notice">{msg}</p>}
      </div>
      <div className="card">
        <h2>Cierre de caja (hoy)</h2>
        {daily ? (
          <div>
            <p><strong>Fecha:</strong> {daily.date}</p>
            <p><strong>Total:</strong> ${daily.total.toFixed(2)}</p>
            <p><strong>Ventas:</strong> {daily.count}</p>
            <div className="row">
              <button className="btn" onClick={load}>Actualizar</button>
              <button className="btn" onClick={exportDailyPDF}>Exportar PDF</button>
            </div>
          </div>
        ) : <p>Cargando...</p>}
      </div>
    </div>
  );
}

function Reports({ token }){
  const [from, setFrom] = useState(()=> new Date().toISOString().slice(0,10).replace(/\d{2}$/, '01'));
  const [to, setTo] = useState(()=> new Date().toISOString().slice(0,10));
  const [stock, setStock] = useState([]);
  useEffect(()=>{ api('/products', { token }).then(setStock); },[]);
  async function exportSalesPDF(){
    const blob = await api(`/reports/sales.pdf?from=${from}&to=${to}`, { token });
    saveBlob(blob, `ventas-${from}_a_${to}.pdf`);
  }
  async function exportSalesXLSX(){
    const blob = await api(`/reports/sales.xlsx?from=${from}&to=${to}`, { token });
    saveBlob(blob, `ventas-${from}_a_${to}.xlsx`);
  }
  async function exportStockXLSX(){
    const blob = await api(`/reports/stock.xlsx`, { token });
    saveBlob(blob, `stock.xlsx`);
  }
  async function backupDB(){
    const blob = await api(`/backup`, { token });
    saveBlob(blob, `bakery.db`);
  }
  return (
    <div className="container grid" style={{marginTop:14}}>
      <div className="card">
        <h2>Exportar ventas</h2>
        <div className="row">
          <label>Desde <input type="date" className="input" value={from} onChange={e=>setFrom(e.target.value)} /></label>
          <label>Hasta <input type="date" className="input" value={to} onChange={e=>setTo(e.target.value)} /></label>
          <button className="btn" onClick={exportSalesPDF}>PDF</button>
          <button className="btn" onClick={exportSalesXLSX}>Excel</button>
        </div>
      </div>
      <div className="card">
        <h2>Stock actual</h2>
        <div className="row">
          <button className="btn" onClick={exportStockXLSX}>Exportar Excel</button>
        </div>
        <table className="table">
          <thead><tr><th>Producto</th><th>Stock</th><th>Público</th><th>Revendedor</th></tr></thead>
          <tbody>
            {stock.map(s => <tr key={s.id}><td>{s.name}</td><td>{s.stock}</td><td>{s.price_public}</td><td>{s.price_reseller}</td></tr>)}
          </tbody>
        </table>
      </div>
      <div className="card">
        <h2>Backup de BD</h2>
        <p>Descarga la base de datos SQLite actual.</p>
        <button className="btn" onClick={backupDB}>Descargar backup</button>
      </div>
    </div>
  );
}

function UsersAdmin({ token }){
  const [rows, setRows] = useState([]);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('user');
  async function load(){ setRows(await api('/users', { token })); }
  useEffect(()=>{ load(); },[]);
  async function addUser(e){
    e.preventDefault();
    await api('/users', { method:'POST', token, body:{ username, password, role } });
    setUsername(''); setPassword(''); setRole('user'); load();
  }
  async function resetPassword(u){
    const pwd = prompt('Nueva contraseña para '+u.username);
    if(!pwd) return;
    await api(`/users/${u.id}`, { method:'PUT', token, body:{ password: pwd, role: u.role } });
    alert('Contraseña actualizada');
  }
  async function changeRole(u){
    const r = prompt('Nuevo rol (admin/user):', u.role);
    if(!r) return;
    await api(`/users/${u.id}`, { method:'PUT', token, body:{ role: r } });
    load();
  }
  async function del(u){
    if(!confirm('¿Eliminar usuario?')) return;
    await api(`/users/${u.id}`, { method:'DELETE', token });
    load();
  }
  return (
    <div className="container" style={{marginTop:14}}>
      <div className="card">
        <h2>Usuarios</h2>
        <form onSubmit={addUser} className="row">
          <input className="input" placeholder="Usuario" value={username} onChange={e=>setUsername(e.target.value)} />
          <input className="input" placeholder="Contraseña" value={password} onChange={e=>setPassword(e.target.value)} />
          <select className="input" value={role} onChange={e=>setRole(e.target.value)}>
            <option value="user">user</option>
            <option value="admin">admin</option>
          </select>
          <button className="btn primary" type="submit">Agregar</button>
        </form>
        <table className="table">
          <thead><tr><th>Usuario</th><th>Rol</th><th>Acciones</th></tr></thead>
          <tbody>
            {rows.map(u => (
              <tr key={u.id}>
                <td>{u.username}</td>
                <td>{u.role}</td>
                <td className="row">
                  <button className="btn" onClick={()=>resetPassword(u)}>Cambiar contraseña</button>
                  <button className="btn" onClick={()=>changeRole(u)}>Cambiar rol</button>
                  <button className="btn danger" onClick={()=>del(u)}>Eliminar</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function App(){
  const { user, login, logout } = useAuth();
  const [view, setView] = useState('dashboard');
  if(!user) return <Login onLogin={login} />;
  return (
    <div>
      <Header user={user} onLogout={logout} setView={setView} />
      {view==='dashboard' && <Dashboard token={user.token} />}
      {view==='admin' && user.role==='admin' && <AdminPanel token={user.token} />}
      {view==='venta' && <UserPanel token={user.token} />}
      {view==='reportes' && user.role==='admin' && <Reports token={user.token} />}
      {view==='usuarios' && user.role==='admin' && <UsersAdmin token={user.token} />}
    </div>
  );
}
