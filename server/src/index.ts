import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.join(__dirname, '../../.env') });

import './db'; // ensure schema is created before routes load
import { assertJwtSecret, buildApp } from './app';

assertJwtSecret(); // fail-loud BEFORE binding: no weak-secret boots

const app = buildApp();
const PORT = parseInt(process.env.PORT || '3000', 10);

app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
