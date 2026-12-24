FROM node:22-alpine AS web

WORKDIR /app/web
RUN corepack enable && corepack prepare pnpm@12.23.0 --activate
COPY web/package.json web/pnpm-lock.yaml web/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY web/ ./
RUN pnpm build

FROM oven/bun:1-alpine

WORKDIR /app
ENV NODE_ENV=production
COPY package.json bun.lock tsconfig.json ./
COPY server.ts ./
COPY lib ./lib
COPY vendor ./vendor
COPY config.yaml.bak ./config.yaml.bak
COPY config.yaml.bak ./config.yaml
COPY --from=web /app/web/dist ./web/dist
RUN mkdir -p /app/data /app/logs
EXPOSE 8318
CMD ["bun", "server.ts"]
