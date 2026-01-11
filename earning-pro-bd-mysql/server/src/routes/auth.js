import { Router } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import pool from '../db.js';

const router = Router();

const registerSchema = z.object({
  name: z.string().min(2).max(120),
  username: z.string().regex(/^[a-zA-Z0-9_]+$/),
  phone: z.string().min(6).max(30),
  email: z.string().email(),
  password: z.string().min(6)
});

const loginSchema = z.object({
  identifier: z.string().min(3),
  password: z.string().min(6)
});

router.post('/register', async (req, res) => {
  try {
    const data = registerSchema.parse(req.body);
    const [existing] = await pool.query(
      'SELECT id FROM users WHERE email = ? OR phone = ? OR username = ? LIMIT 1',
      [data.email, data.phone, data.username]
    );
    if (existing.length) {
      return res.status(409).json({ error: 'User already exists' });
    }
    const passwordHash = await bcrypt.hash(data.password, 10);
    const [result] = await pool.query(
      'INSERT INTO users (name, username, phone, email, password_hash) VALUES (?, ?, ?, ?, ?)',
      [data.name, data.username, data.phone, data.email, passwordHash]
    );
    const token = jwt.sign({ id: result.insertId }, process.env.JWT_SECRET, { expiresIn: '7d' });
    return res.json({ token });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

router.post('/login', async (req, res) => {
  try {
    const data = loginSchema.parse(req.body);
    const [rows] = await pool.query(
      'SELECT id, password_hash, is_blocked FROM users WHERE email = ? OR phone = ? LIMIT 1',
      [data.identifier, data.identifier]
    );
    if (!rows.length) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const user = rows[0];
    if (user.is_blocked) {
      return res.status(403).json({ error: 'Account blocked' });
    }
    const match = await bcrypt.compare(data.password, user.password_hash);
    if (!match) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const token = jwt.sign({ id: user.id }, process.env.JWT_SECRET, { expiresIn: '7d' });
    return res.json({ token });
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
});

export default router;
