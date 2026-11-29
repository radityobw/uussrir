import { bootstrapApiServer } from './index.js';

process.env.NODE_ENV = process.env.NODE_ENV || 'development';
process.env.STORE_DRIVER = process.env.STORE_DRIVER || 'memory';
process.env.PORT = process.env.PORT || '8080';
process.env.DEMO_STATE_FILE =
  process.env.DEMO_STATE_FILE || 'apps/api-worker/.local-demo-state.json';
process.env.APP_BASE_URL = process.env.APP_BASE_URL || 'http://127.0.0.1:5174';
process.env.PUBLIC_PORTFOLIO_URL = process.env.PUBLIC_PORTFOLIO_URL || 'http://127.0.0.1:4321';
process.env.ASSET_PUBLIC_BASE_URL =
  process.env.ASSET_PUBLIC_BASE_URL || 'http://127.0.0.1:5174/api/v1/local-storage';
process.env.AUTH_SECRET =
  process.env.AUTH_SECRET || 'local-demo-auth-secret-32-characters-minimum';
process.env.ENCRYPTION_MASTER_KEY =
  process.env.ENCRYPTION_MASTER_KEY || 'local-demo-master-key-32-chars-minimum';
process.env.DATABASE_URL = process.env.DATABASE_URL || 'memory://local';

bootstrapApiServer().catch((err) => {
  console.error(err);
  process.exit(1);
});
