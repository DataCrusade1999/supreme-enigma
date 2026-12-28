import { defineApp } from '@strapi/strapi';

const REQUIRED = [
  'APP_KEYS',
  'API_TOKEN_SALT',
  'ADMIN_JWT_SECRET',
  'ENCRYPTION_KEY',
  'MEDIA_BUCKET',
  'MEDIA_URL',
  'AWS_CREDENTIALS_JSON',
];

export default defineApp({
  // Strapi only warns about some missing settings, and then runs without them.
  register() {
    const missing = REQUIRED.filter((name) => !process.env[name]);
    if (missing.length > 0) {
      throw new Error(`Not starting without ${missing.join(', ')}`);
    }
    // Every picture's address is stored with this in front, so a bare domain would break them.
    if (!/^https?:\/\//.test(process.env.MEDIA_URL!)) {
      throw new Error('Not starting: MEDIA_URL has no http:// or https://');
    }
  },
});
