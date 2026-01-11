import { Router } from 'express';
import { userAuth } from '../middleware/auth.js';
import { withTransaction } from '../db.js';

const router = Router();

router.post('/demo-complete', userAuth, async (req, res) => {
  try {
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
      const newBalance = user.balance_coins + 1;
      await connection.query('UPDATE users SET balance_coins = ? WHERE id = ?', [newBalance, user.id]);
      await connection.query(
        "INSERT INTO ledger (user_id, type, amount_coins, meta) VALUES (?, 'EARN', ?, JSON_OBJECT('source', 'demo'))",
        [user.id, 1]
      );
      return newBalance;
    });
    return res.json({ balance: result });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

export default router;
