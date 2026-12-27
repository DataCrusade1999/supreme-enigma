import { defineApp } from '@strapi/strapi';

const SECRETS = ['APP_KEYS', 'API_TOKEN_SALT', 'ADMIN_JWT_SECRET', 'ENCRYPTION_KEY'];

export default defineApp({
  // Strapi only warns about some missing secrets, and then runs without them.
  register() {
    const missing = SECRETS.filter((name) => !process.env[name]);
    if (missing.length > 0) {
      throw new Error(`Not starting without ${missing.join(', ')}`);
    }
  },
});
