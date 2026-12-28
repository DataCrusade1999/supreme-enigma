import type { Core } from '@strapi/strapi';
import { awsCredentials } from '../src/aws-credentials';

const config = ({ env }: Core.Config.Shared.ConfigParams): Core.Config.Plugin => ({
  upload: {
    config: {
      provider: 'aws-s3',
      providerOptions: {
        // Visitors get pictures from CloudFront; the bucket is private.
        baseUrl: env('MEDIA_URL'),
        s3Options: {
          region: 'us-east-1',
          credentials: awsCredentials,
          // Left out, ACL would be public-read, which the bucket refuses.
          params: { Bucket: env('MEDIA_BUCKET'), ACL: undefined },
        },
      },
      security: {
        // No SVG: it can carry scripts.
        allowedTypes: ['image/*', 'video/*', 'audio/*', 'application/pdf'],
        deniedTypes: ['image/svg+xml'],
      },
    },
  },
});

export default config;
