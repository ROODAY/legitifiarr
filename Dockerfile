# syntax=docker/dockerfile:1
FROM node:24-slim AS build
WORKDIR /app
# Build tools only needed if better-sqlite3 has no prebuilt binary for this platform.
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci
COPY . .
RUN npm run build

# Production dependencies, built on the same base image as the runtime.
FROM node:24-slim AS deps
WORKDIR /app
RUN apt-get update \
 && apt-get install -y --no-install-recommends python3 make g++ \
 && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
COPY server/package.json server/
COPY web/package.json web/
RUN npm ci --omit=dev -w server

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production \
    LEGITIFIARR_CONFIG_DIR=/config \
    PORT=9393
COPY package.json ./
COPY --from=deps /app/node_modules ./node_modules
COPY --from=deps /app/server ./server
COPY --from=build /app/server/dist server/dist
COPY --from=build /app/server/drizzle server/drizzle
COPY --from=build /app/web/dist web/dist
VOLUME /config
EXPOSE 9393
CMD ["node", "server/dist/main.js"]
