import type { Core } from '@strapi/strapi';

const config = ({ env }: Core.Config.Shared.ConfigParams): Core.Config.Server => ({
  host: env('HOST', '0.0.0.0'),
  port: env.int('PORT', 1337),
  app: {
    keys: env.array('APP_KEYS')!,
  },
  // Caddy ends TLS, and only Caddy reaches this port. Without this, Strapi takes every
  // request for plain HTTP and sends the sign-in cookie without Secure.
  proxy: {
    koa: true,
  },
  // Content is copied between instances through files, never over the network.
  transfer: {
    remote: {
      enabled: false,
    },
  },
});

export default config;
