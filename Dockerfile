# syntax=docker/dockerfile:1

# ---- build: install all dependencies and compile TypeScript ----
FROM node:22-alpine AS build
WORKDIR /app
# Toolchain for native modules (bcrypt, argon2) when no prebuilt binary matches
RUN apk add --no-cache python3 make g++
COPY package*.json ./
RUN npm install --no-audit --no-fund
COPY tsconfig.json nest-cli.json ./
COPY src ./src
RUN npm run build

# ---- prod-deps: production dependencies only ----
FROM node:22-alpine AS prod-deps
WORKDIR /app
RUN apk add --no-cache python3 make g++
COPY package*.json ./
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force

# ---- runtime: compiled output and production dependencies ----
FROM node:22-alpine AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3001
WORKDIR /app
COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./
# The file logger writes to logs/ outside development
RUN mkdir -p logs && chown node:node logs
USER node
EXPOSE 3001
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "require('http').get('http://127.0.0.1:' + (process.env.PORT || 3001) + '/health', (r) => process.exit(r.statusCode === 200 ? 0 : 1)).on('error', () => process.exit(1))"
# Migrations: run `node node_modules/typeorm/cli.js migration:run -d dist/data-source.js`
# as a one-off command with this image before starting (docker-compose.yml does this).
CMD ["node", "dist/main.js"]
