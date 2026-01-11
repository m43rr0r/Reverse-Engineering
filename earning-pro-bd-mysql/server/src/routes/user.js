import { Router } from 'express';
import pool from '../db.js';
import { userAuth } from '../middleware/auth.js';

const router = Router();

router.get('/me', userAuth, async (req, res) => {
  const [rows] = await pool.query(
    'SELECT id, name, username, phone, email, balance_coins, is_blocked, created_at FROM users WHERE id = ? LIMIT 1',
    [req.user.id]
  );
  if (!rows.length) {
    return res.status(404).json({ error: 'User not found' });
  }
  return res.json(rows[0]);
});

router.get('/ledger', userAuth, async (req, res) => {
  const [rows] = await pool.query(
    'SELECT id, type, amount_coins, meta, created_at FROM ledger WHERE user_id = ? ORDER BY id DESC LIMIT 50',
    [req.user.id]
  );
  return res.json(rows);
});

export default router;
