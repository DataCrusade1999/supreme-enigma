import path from 'path';
import type { Core } from '@strapi/strapi';

// A relative DATABASE_FILENAME starts at the project's root, where Strapi runs.
const config = ({ env }: Core.Config.Shared.ConfigParams): Core.Config.Database => ({
  connection: {
    client: 'sqlite',
    connection: {
      filename: path.resolve(env('DATABASE_FILENAME', '.tmp/data.db')),
    },
    useNullAsDefault: true,
  },
});

export default config;
