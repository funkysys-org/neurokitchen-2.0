import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.join(__dirname, '../../.env') });

import './db'; // ensure schema is created before routes load
import express from 'express';
import cors from 'cors';
import grocyRouter from './routes/grocy';
import chatRouter from './routes/chat';
import authRouter from './routes/auth';
import { requireAuth } from './middleware/auth';

const app = express();
const PORT = parseInt(process.env.PORT || '3000', 10);

app.use(cors());
app.use(express.json());

// Public auth route
app.use('/api/auth', authRouter);

// Protected API routes
app.use('/api/grocy', requireAuth, grocyRouter);
app.use('/api/chat', requireAuth, chatRouter);

// Health check (public)
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', grocy_url: process.env.GROCY_BASE_URL });
});

// Serve static React build in production
const CLIENT_BUILD = path.join(__dirname, '../public');
app.use(express.static(CLIENT_BUILD));
app.get('*', (_req, res) => {
  res.sendFile(path.join(CLIENT_BUILD, 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Grocy instance: ${process.env.GROCY_BASE_URL}`);
});
