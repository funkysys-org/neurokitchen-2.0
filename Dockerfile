# ── Stage 1: Build React client ──────────────────────────────────────────────
FROM node:20-alpine AS client-builder

WORKDIR /app

# Install client dependencies
COPY package.json package-lock.json* ./
RUN npm ci

# Copy client source and build
COPY index.html vite.config.ts tailwind.config.js postcss.config.js tsconfig*.json ./
COPY src ./src
COPY public ./public

RUN npm run build


# ── Stage 2: Build Express server ────────────────────────────────────────────
FROM node:20-alpine AS server-builder

WORKDIR /app/server

COPY server/package.json server/package-lock.json* ./
RUN npm ci

COPY server/tsconfig.json ./
COPY server/src ./src

RUN npm run build


# ── Stage 3: Production runtime ──────────────────────────────────────────────
FROM node:20-alpine AS runtime

RUN apk add --no-cache dumb-init

WORKDIR /app

# Copy server production dependencies
COPY server/package.json server/package-lock.json* ./
RUN npm ci --omit=dev

# Copy compiled server
COPY --from=server-builder /app/server/dist ./dist

# Copy React build output (served as static files by Express)
COPY --from=client-builder /app/dist ./public

# Create data directory for SQLite
RUN mkdir -p /app/data && chown -R node:node /app

USER node

EXPOSE 3000

ENTRYPOINT ["dumb-init", "--"]
CMD ["node", "dist/index.js"]
