// Generates every secret a self-hosted Supabase needs. Run on the server:
//   sudo docker run --rm -v "$PWD":/w node:20-alpine node /w/gen-keys.mjs > keys.env
// Output is KEY=VALUE lines. Keep keys.env private: it holds the service-role key.
import { createHmac, randomBytes } from 'node:crypto';

const b64 = (o) => Buffer.from(typeof o === 'string' ? o : JSON.stringify(o)).toString('base64url');
const hex = (n) => randomBytes(n).toString('hex');
const alnum = (n) => {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  return Array.from(randomBytes(n), (b) => chars[b % chars.length]).join('');
};

const jwtSecret = alnum(40);
const sign = (role) => {
  const header = b64({ alg: 'HS256', typ: 'JWT' });
  const now = Math.floor(Date.now() / 1000);
  // ten years: the anon key is public, the service key never leaves the server
  const payload = b64({ role, iss: 'supabase', iat: now, exp: now + 60 * 60 * 24 * 365 * 10 });
  const sig = createHmac('sha256', jwtSecret).update(`${header}.${payload}`).digest('base64url');
  return `${header}.${payload}.${sig}`;
};

const out = {
  POSTGRES_PASSWORD: alnum(32),
  JWT_SECRET: jwtSecret,
  ANON_KEY: sign('anon'),
  SERVICE_ROLE_KEY: sign('service_role'),
  DASHBOARD_USERNAME: 'organizer',
  DASHBOARD_PASSWORD: alnum(20),
  SECRET_KEY_BASE: hex(32),
  VAULT_ENC_KEY: hex(16), // exactly 32 characters
  PG_META_CRYPTO_KEY: hex(16),
  LOGFLARE_PUBLIC_ACCESS_TOKEN: alnum(32),
  LOGFLARE_PRIVATE_ACCESS_TOKEN: alnum(32),
};
for (const [k, v] of Object.entries(out)) console.log(`${k}=${v}`);
