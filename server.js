import express from 'express';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const { Pool } = pg;
const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_URL?.includes('localhost') ? false : { rejectUnauthorized: false } });
const PORT = process.env.PORT || 3000;
const SECRET = process.env.SESSION_SECRET;
if (!process.env.DATABASE_URL || !SECRET || !process.env.ADMIN_CODE || !process.env.ADMIN_PASSWORD) {
  console.error('Missing DATABASE_URL, SESSION_SECRET, ADMIN_CODE or ADMIN_PASSWORD'); process.exit(1);
}
app.set('trust proxy', 1);
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());
const authLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false });
const cookieOptions = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', maxAge: 14 * 24 * 60 * 60 * 1000, path: '/' };
function issue(res, user) { res.cookie('session', jwt.sign({ id: user.id, role: user.role }, SECRET, { expiresIn: '14d' }), cookieOptions); }
async function current(req, res, next) {
  try { const token = req.cookies.session; if (!token) return res.status(401).json({ error: 'سجّل الدخول أولاً' }); const p = jwt.verify(token, SECRET); const q = await pool.query('SELECT id,name,code,role FROM users WHERE id=$1', [p.id]); if (!q.rowCount) return res.status(401).json({ error: 'الحساب غير موجود' }); req.user=q.rows[0]; next(); }
  catch { res.status(401).json({ error: 'انتهت الجلسة؛ سجّل الدخول مرة أخرى' }); }
}
const adminOnly = (req,res,next)=>req.user?.role==='admin'?next():res.status(403).json({error:'غير مسموح'});
async function init(){
  await pool.query(fs.readFileSync(path.join(__dirname,'schema.sql'),'utf8'));
  const code=process.env.ADMIN_CODE.trim();
  const exists=await pool.query('SELECT id FROM users WHERE code=$1',[code]);
  if(!exists.rowCount){const hash=await bcrypt.hash(process.env.ADMIN_PASSWORD,12);await pool.query("INSERT INTO users(name,code,password_hash,role) VALUES($1,$2,$3,'admin')",[process.env.ADMIN_NAME||'Administrator',code,hash]);}
}
app.post('/api/register',authLimit,async(req,res)=>{
  try { const name=String(req.body.name||'').trim(),code=String(req.body.code||'').trim(),password=String(req.body.password||'');
    if(name.length<2||name.length>80||!/^[\p{L}\p{N}_-]{3,32}$/u.test(code)||password.length<8||password.length>100) return res.status(400).json({error:'راجع الاسم والكود (3-32 حرفاً/رقماً) وكلمة المرور (8 أحرف على الأقل)'});
    const hash=await bcrypt.hash(password,12);const q=await pool.query("INSERT INTO users(name,code,password_hash,role) VALUES($1,$2,$3,'student') RETURNING id,name,code,role",[name,code,hash]);await pool.query('INSERT INTO progress(user_id) VALUES($1)',[q.rows[0].id]);issue(res,q.rows[0]);res.json(q.rows[0]);
  } catch(e){if(e.code==='23505')return res.status(409).json({error:'كود الطالب مستخدم بالفعل'});console.error(e);res.status(500).json({error:'تعذر إنشاء الحساب'});}
});
app.post('/api/login',authLimit,async(req,res)=>{try{const code=String(req.body.code||'').trim(),password=String(req.body.password||'');const q=await pool.query('SELECT id,name,code,password_hash,role FROM users WHERE code=$1',[code]);if(!q.rowCount||!(await bcrypt.compare(password,q.rows[0].password_hash)))return res.status(401).json({error:'الكود أو كلمة المرور غير صحيحة'});const u=q.rows[0];issue(res,u);res.json({id:u.id,name:u.name,code:u.code,role:u.role});}catch(e){console.error(e);res.status(500).json({error:'تعذر تسجيل الدخول'});}});
app.post('/api/logout',(req,res)=>{res.clearCookie('session',{...cookieOptions,maxAge:0});res.json({ok:true});});
app.get('/api/me',current,(req,res)=>res.json(req.user));
app.get('/api/progress',current,async(req,res)=>{const q=await pool.query('SELECT answers FROM progress WHERE user_id=$1',[req.user.id]);res.json(q.rows[0]?.answers||{a:{},w:{}});});
app.put('/api/progress',current,async(req,res)=>{const a=req.body;if(!a||typeof a!=='object'||!a.a||!a.w||typeof a.a!=='object'||typeof a.w!=='object')return res.status(400).json({error:'بيانات التقدم غير صحيحة'});await pool.query('INSERT INTO progress(user_id,answers,updated_at) VALUES($1,$2,NOW()) ON CONFLICT(user_id) DO UPDATE SET answers=EXCLUDED.answers,updated_at=NOW()',[req.user.id,JSON.stringify(a)]);res.json({ok:true});});
app.get('/api/admin/students',current,adminOnly,async(req,res)=>{const q=await pool.query("SELECT u.id,u.name,u.code,u.created_at,p.answers,p.updated_at FROM users u LEFT JOIN progress p ON p.user_id=u.id WHERE u.role='student' ORDER BY u.created_at DESC");res.json(q.rows.map(x=>({id:x.id,name:x.name,code:x.code,created_at:x.created_at,updated_at:x.updated_at,answers:x.answers||{a:{},w:{}}})));});
app.get('/admin.html',current,adminOnly,(req,res)=>res.sendFile(path.join(__dirname,'public','admin.html')));
app.use(express.static(path.join(__dirname, 'public')));
app.get('/health',(_,res)=>res.json({ok:true}));
init().then(()=>app.listen(PORT,()=>console.log(`Listening on ${PORT}`))).catch(e=>{console.error(e);process.exit(1)});
