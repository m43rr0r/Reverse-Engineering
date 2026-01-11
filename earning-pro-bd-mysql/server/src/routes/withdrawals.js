import { Router } from 'express';
import { z } from 'zod';
import { userAuth } from '../middleware/auth.js';
import { withTransaction } from '../db.js';
import pool from '../db.js';

const router = Router();

const requestSchema = z.object({
  method: z.enum(['BKASH', 'NAGAD', 'CRYPTO']),
  account: z.string().min(4).max(200),
  amountCoins: z.number().int().min(10)
});

router.post('/request', userAuth, async (req, res) => {
  try {
    const data = requestSchema.parse(req.body);
    const result = await withTransaction(async (connection) => {
      const [users] = await connection.query(
        'SELECT id, balance_coins, is_blocked FROM users WHERE id = ? FOR UPDATE',
        [req.user.id]
      );
      if (!users.length) {
        throw new Error('User not found');
      }
      const user = users[0];
      if (user.is_blocked) {
        throw new Error('Account blocked');
      }
      if (user.balance_coins < data.amountCoins) {
        throw new Error('Insufficient balance');
      }
      const newBalance = user.balance_coins - data.amountCoins;
      const [withdrawResult] = await connection.query(
        'INSERT INTO withdrawals (user_id, method, account, amount_coins, status) VALUES (?, ?, ?, ?, "PENDING")',
        [user.id, data.method, data.account, data.amountCoins]
      );
      await connection.query('UPDATE users SET balance_coins = ? WHERE id = ?', [newBalance, user.id]);
      await connection.query(
        "INSERT INTO ledger (user_id, type, amount_coins, meta) VALUES (?, 'WITHDRAW_REQUEST', ?, JSON_OBJECT('withdrawalId', ?, 'method', ?))",
        [user.id, -data.amountCoins, withdrawResult.insertId, data.method]
      );
      return withdrawResult.insertId;
    });
    return res.json({ id: result });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

router.get('/mine', userAuth, async (req, res) => {
  const [rows] = await pool.query(
    'SELECT id, method, account, amount_coins, status, admin_note, created_at, updated_at FROM withdrawals WHERE user_id = ? ORDER BY id DESC',
    [req.user.id]
  );
  return res.json(rows);
});

export default router;
