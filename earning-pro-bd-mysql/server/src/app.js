import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import bcrypt from 'bcrypt';

import pool from './db.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/user.js';
import earnRoutes from './routes/earn.js';
import withdrawalRoutes from './routes/withdrawals.js';
import postbackRoutes from './routes/postback.js';
import adminRoutes from './routes/admin.js';

dotenv.config();

const app = express();

const origins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: origins.length ? origins : true,
    credentials: true
  })
);
app.use(express.json());

app.get('/health', (req, res) => {
  res.json({ ok: true });
});

app.use('/api/auth', authRoutes);
app.use('/api/user', userRoutes);
app.use('/api/earn', earnRoutes);
app.use('/api/withdrawals', withdrawalRoutes);
app.use('/api/postback', postbackRoutes);
app.use('/api/admin', adminRoutes);

async function bootstrapAdmin() {
  const email = process.env.ADMIN_BOOTSTRAP_EMAIL;
  const password = process.env.ADMIN_BOOTSTRAP_PASSWORD;
  if (!email || !password) {
    return;
  }
  const [rows] = await pool.query('SELECT id FROM admin_users WHERE email = ? LIMIT 1', [email]);
  if (rows.length) {
    return;
  }
  const passwordHash = await bcrypt.hash(password, 10);
  await pool.query(
    'INSERT INTO admin_users (email, password_hash, role) VALUES (?, ?, ?)',
    [email, passwordHash, 'SUPER_ADMIN']
  );
  // eslint-disable-next-line no-console
  console.log('Admin bootstrap created for', email);
}

const port = process.env.PORT || 4000;

app.listen(port, async () => {
  await bootstrapAdmin();
  // eslint-disable-next-line no-console
  console.log(`Earning Pro Bd server listening on ${port}`);
});
