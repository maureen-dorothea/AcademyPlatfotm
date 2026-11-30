# Multi-stage production Dockerfile for PT. IKPP T&D Digital Automation Platform
# Build context: repository root (.. relative to infra/docker-compose.yml)

# -----------------------------------------------------------------------------
# Stage 1: Build React/Vite Client SPA
# -----------------------------------------------------------------------------
FROM node:22-alpine AS client-builder

WORKDIR /workspace/client
COPY client/package.json client/package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi
COPY client/ ./
RUN npm run build

# -----------------------------------------------------------------------------
# Stage 2: Build Express/TypeScript Server
# -----------------------------------------------------------------------------
FROM node:22-alpine AS server-builder

WORKDIR /workspace/server
COPY server/package.json server/package-lock.json* ./
RUN if [ -f package-lock.json ]; then npm ci; else npm install; fi
COPY server/ ./
RUN npm run build && \
    mkdir -p dist/db && \
    cp -f src/db/*.sql dist/db/ 2>/dev/null || true

# -----------------------------------------------------------------------------
# Stage 3: Minimal Non-Root Runtime
# -----------------------------------------------------------------------------
FROM node:22-alpine AS runtime

RUN apk add --no-cache tzdata

ENV NODE_ENV=production \
    PORT=3000 \
    TZ=Asia/Jakarta

WORKDIR /app

COPY server/package.json server/package-lock.json* ./server/
RUN cd /app/server && \
    if [ -f package-lock.json ]; then npm ci --omit=dev; else npm install --omit=dev; fi && \
    npm cache clean --force

COPY --from=server-builder /workspace/server/dist ./server/dist
COPY --from=server-builder /workspace/server/src/db/schema.sql ./server/src/db/schema.sql
COPY --from=client-builder /workspace/client/dist ./client/dist

RUN addgroup -S ikpp && \
    adduser -S -G ikpp ikpp && \
    mkdir -p /app/data && \
    chown -R ikpp:ikpp /app

USER ikpp
WORKDIR /app/server

EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "dist/index.js"]
