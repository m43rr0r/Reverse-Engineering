import { Router } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import pool, { withTransaction } from '../db.js';
import { adminAuth } from '../middleware/auth.js';

const router = Router();

const adminLoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6)
});

router.post('/login', async (req, res) => {
  try {
    const data = adminLoginSchema.parse(req.body);
    const [rows] = await pool.query(
      'SELECT id, password_hash, is_disabled, role FROM admin_users WHERE email = ? LIMIT 1',
      [data.email]
    );
    if (!rows.length) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const admin = rows[0];
    if (admin.is_disabled) {
      return res.status(403).json({ error: 'Admin disabled' });
    }
    const match = await bcrypt.compare(data.password, admin.password_hash);
    if (!match) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const token = jwt.sign({ id: admin.id, role: admin.role }, process.env.ADMIN_JWT_SECRET, {
      expiresIn: '7d'
    });
    return res.json({ token });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

router.use(adminAuth);

router.get('/stats', async (req, res) => {
  const [[userCount]] = await pool.query('SELECT COUNT(*) AS count FROM users');
  const [[pendingWithdrawals]] = await pool.query(
    "SELECT COUNT(*) AS count FROM withdrawals WHERE status = 'PENDING'"
  );
  const [[totalBalance]] = await pool.query('SELECT COALESCE(SUM(balance_coins),0) AS total FROM users');
  return res.json({
    users: userCount.count,
    pendingWithdrawals: pendingWithdrawals.count,
    totalBalanceCoins: totalBalance.total
  });
});

router.get('/users', async (req, res) => {
  const [rows] = await pool.query(
    'SELECT id, name, username, phone, email, balance_coins, is_blocked, created_at FROM users ORDER BY id DESC LIMIT 200'
  );
  return res.json(rows);
});

router.post('/users/:id/block', async (req, res) => {
  await pool.query('UPDATE users SET is_blocked = 1 WHERE id = ?', [req.params.id]);
  return res.json({ ok: true });
});

router.post('/users/:id/unblock', async (req, res) => {
  await pool.query('UPDATE users SET is_blocked = 0 WHERE id = ?', [req.params.id]);
  return res.json({ ok: true });
});

const adjustSchema = z.object({
  amountCoins: z.number().int(),
  note: z.string().min(2).max(200)
});

router.post('/users/:id/adjust', async (req, res) => {
  try {
    const data = adjustSchema.parse(req.body);
    if (data.amountCoins === 0) {
      return res.status(400).json({ error: 'Amount cannot be zero' });
    }
    await withTransaction(async (connection) => {
      const [users] = await connection.query(
        'SELECT id, balance_coins FROM users WHERE id = ? FOR UPDATE',
        [req.params.id]
      );
      if (!users.length) {
        throw new Error('User not found');
      }
      const user = users[0];
      const newBalance = user.balance_coins + data.amountCoins;
      if (newBalance < 0) {
        throw new Error('Resulting balance cannot be negative');
      }
      await connection.query('UPDATE users SET balance_coins = ? WHERE id = ?', [newBalance, user.id]);
      await connection.query(
        "INSERT INTO ledger (user_id, type, amount_coins, meta) VALUES (?, 'ADJUSTMENT', ?, JSON_OBJECT('note', ?, 'adminId', ?))",
        [user.id, data.amountCoins, data.note, req.admin.id]
      );
    });
    return res.json({ ok: true });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

router.get('/withdrawals', async (req, res) => {
  const status = req.query.status || 'PENDING';
  const [rows] = await pool.query(
    'SELECT id, user_id, method, account, amount_coins, status, admin_note, created_at, updated_at FROM withdrawals WHERE status = ? ORDER BY id DESC',
    [status]
  );
  return res.json(rows);
});

const noteSchema = z.object({
  note: z.string().min(2).max(200)
});

router.post('/withdrawals/:id/approve', async (req, res) => {
  try {
    const data = noteSchema.parse(req.body);
    await withTransaction(async (connection) => {
      const [rows] = await connection.query(
        'SELECT id, user_id, amount_coins, status FROM withdrawals WHERE id = ? FOR UPDATE',
        [req.params.id]
      );
      if (!rows.length) {
        throw new Error('Withdrawal not found');
      }
      const withdrawal = rows[0];
      if (withdrawal.status !== 'PENDING') {
        throw new Error('Withdrawal already processed');
      }
      await connection.query('UPDATE withdrawals SET status = "APPROVED", admin_note = ? WHERE id = ?', [
        data.note,
        withdrawal.id
      ]);
      await connection.query(
        "INSERT INTO ledger (user_id, type, amount_coins, meta) VALUES (?, 'WITHDRAW_APPROVED', 0, JSON_OBJECT('withdrawalId', ?, 'adminId', ?))",
        [withdrawal.user_id, withdrawal.id, req.admin.id]
      );
    });
    return res.json({ ok: true });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

router.post('/withdrawals/:id/reject', async (req, res) => {
  try {
    const data = noteSchema.parse(req.body);
    await withTransaction(async (connection) => {
      const [rows] = await connection.query(
        'SELECT id, user_id, amount_coins, status FROM withdrawals WHERE id = ? FOR UPDATE',
        [req.params.id]
      );
      if (!rows.length) {
        throw new Error('Withdrawal not found');
      }
      const withdrawal = rows[0];
      if (withdrawal.status !== 'PENDING') {
        throw new Error('Withdrawal already processed');
      }
      const [users] = await connection.query(
        'SELECT id, balance_coins FROM users WHERE id = ? FOR UPDATE',
        [withdrawal.user_id]
      );
      if (!users.length) {
        throw new Error('User not found');
      }
      const user = users[0];
      const newBalance = user.balance_coins + withdrawal.amount_coins;
      await connection.query('UPDATE users SET balance_coins = ? WHERE id = ?', [newBalance, user.id]);
      await connection.query('UPDATE withdrawals SET status = "REJECTED", admin_note = ? WHERE id = ?', [
        data.note,
        withdrawal.id
      ]);
      await connection.query(
        "INSERT INTO ledger (user_id, type, amount_coins, meta) VALUES (?, 'WITHDRAW_REJECTED', ?, JSON_OBJECT('withdrawalId', ?, 'adminId', ?))",
        [withdrawal.user_id, withdrawal.amount_coins, withdrawal.id, req.admin.id]
      );
    });
    return res.json({ ok: true });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

export default router;
