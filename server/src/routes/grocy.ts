import { Router, Request, Response } from 'express';
import { GROCY_BASE_URL, GROCY_API_KEY, grocyFetch } from '../grocy-client';

const router = Router();

router.all('/*', async (req: Request, res: Response) => {
  const grocyPath = req.params[0] || '';
  const queryString = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
  const targetUrl = `${GROCY_BASE_URL}/api/${grocyPath}${queryString}`;

  const headers: Record<string, string> = {
    'GROCY-API-KEY': GROCY_API_KEY,
    'Accept': 'application/json',
  };

  if (req.method !== 'GET' && req.method !== 'DELETE') {
    headers['Content-Type'] = 'application/json';
  }

  try {
    const body = req.method !== 'GET' && req.method !== 'DELETE'
      ? JSON.stringify(req.body)
      : undefined;

    const response = await grocyFetch(targetUrl, {
      method: req.method,
      headers,
      body,
    });

    const contentType = response.headers.get('content-type') || '';
    res.status(response.status);

    if (contentType.includes('application/json')) {
      const data = await response.json();
      res.json(data);
    } else {
      const text = await response.text();
      res.set('Content-Type', contentType || 'text/plain').send(text);
    }
  } catch (err) {
    console.error('Grocy proxy error:', err);
    res.status(502).json({ error: 'Failed to reach Grocy instance' });
  }
});

export default router;
