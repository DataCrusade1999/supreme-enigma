import path from 'path';
import type { Core } from '@strapi/strapi';

// Compiled to dist/config, so the project's root is two levels up. An absolute
// DATABASE_FILENAME, which is what the server sets, is used as it is.
const config = ({ env }: Core.Config.Shared.ConfigParams): Core.Config.Database => ({
  connection: {
    client: 'sqlite',
    connection: {
      filename: path.resolve(__dirname, '..', '..', env('DATABASE_FILENAME', '.tmp/data.db')),
    },
    useNullAsDefault: true,
  },
});

export default config;
