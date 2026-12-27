# Debian, not Alpine: better-sqlite3 and sharp ship ready-made binaries for glibc.
FROM node:24-trixie-slim@sha256:fc3d17e5f2086c620cceb5410af6a7b1e44e6e3079865fbd991101784c896fe6 AS build
WORKDIR /app
ENV STRAPI_TELEMETRY_DISABLED=true
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN NODE_ENV=production npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:24-trixie-slim@sha256:fc3d17e5f2086c620cceb5410af6a7b1e44e6e3079865fbd991101784c896fe6
WORKDIR /app
# Nothing installs packages in the running image, so it has no package managers.
RUN rm -rf /usr/local/lib/node_modules /opt/yarn-* \
      /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/yarn /usr/local/bin/yarnpkg && \
    install -d -o node -g node /data
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/database ./database
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build /app/package.json /app/tsconfig.json /app/favicon.png ./
ARG BUILD_KEY
ENV NODE_ENV=production STRAPI_TELEMETRY_DISABLED=true DATABASE_FILENAME=/data/cms.db BUILD_KEY=$BUILD_KEY
USER node
EXPOSE 1337
CMD ["node_modules/.bin/strapi", "start"]
