# Build the PWA, then run the dependency-free Node server. Build context = this folder (app/).
FROM node:22-alpine AS web
WORKDIR /web
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build:server

FROM node:22-alpine
WORKDIR /srv
COPY server/server.mjs ./server/server.mjs
COPY --from=web /web/dist ./web/dist
ENV HOST=0.0.0.0 PORT=8787 DATA_DIR=/data STATIC_DIR=/srv/web/dist
VOLUME /data
USER node
EXPOSE 8787
CMD ["node", "server/server.mjs"]
