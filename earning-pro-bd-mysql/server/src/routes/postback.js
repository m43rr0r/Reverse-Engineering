import { Router } from 'express';
import crypto from 'crypto';
import { withTransaction } from '../db.js';

const router = Router();

router.get('/complete', async (req, res) => {
  const { userId, eventId, sig } = req.query;
  if (!userId || !eventId || !sig) {
    return res.status(400).json({ error: 'Missing parameters' });
  }
  const payload = `${userId}:${eventId}`;
  const expected = crypto.createHmac('sha256', process.env.POSTBACK_SECRET).update(payload).digest('hex');
  const providedBuffer = Buffer.from(String(sig));
  const expectedBuffer = Buffer.from(expected);
  let validSig = false;
  if (providedBuffer.length === expectedBuffer.length) {
    validSig = crypto.timingSafeEqual(providedBuffer, expectedBuffer);
  } else {
    crypto.timingSafeEqual(expectedBuffer, Buffer.alloc(expectedBuffer.length));
    validSig = false;
  }
  if (!validSig) {
    return res.status(403).json({ error: 'Invalid signature' });
  }

  try {
    const result = await withTransaction(async (connection) => {
      const [events] = await connection.query(
        'SELECT id FROM earn_events WHERE provider_event_id = ? LIMIT 1',
        [eventId]
      );
      if (events.length) {
        return { credited: false };
      }
      await connection.query(
        'INSERT INTO earn_events (provider_event_id, user_id) VALUES (?, ?)',
        [eventId, userId]
      );
      const [users] = await connection.query(
        'SELECT id, balance_coins, is_blocked FROM users WHERE id = ? FOR UPDATE',
        [userId]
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
        "INSERT INTO ledger (user_id, type, amount_coins, meta) VALUES (?, 'EARN', ?, JSON_OBJECT('provider', 'postback', 'eventId', ?))",
        [user.id, 1, eventId]
      );
      return { credited: true };
    });
    return res.json(result);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

export default router;
