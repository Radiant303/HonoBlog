ARG BUN_VERSION=1.4.5

FROM oven/bun:${BUN_VERSION}-slim AS build
WORKDIR /src
COPY shared/markdown ./shared/markdown
COPY backend/package.json backend/bun.lock ./backend/
COPY frontend/package.json frontend/bun.lock ./frontend/
RUN cd backend && bun install --frozen-lockfile \
    && cd ../frontend && bun install --frozen-lockfile
COPY backend ./backend
COPY frontend ./frontend
RUN cd frontend && bun run build \
    && cd ../backend && bun run build

FROM oven/bun:${BUN_VERSION}-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY backend/package.json backend/bun.lock ./backend/
COPY frontend/package.json frontend/bun.lock ./frontend/
RUN cd backend && bun install --frozen-lockfile --production \
    && cd ../frontend && bun install --frozen-lockfile --production
COPY --from=build /src/backend/dist/index.js ./backend/dist/index.js
COPY --from=build /src/frontend/dist ./frontend/dist
WORKDIR /app/backend
RUN mkdir -p /data
ENV HOST=0.0.0.0
ENV PORT=15565
ENV DATABASE_PATH=/data/honoblog.sqlite
ENV FRONTEND_DIST=/app/frontend/dist/client
ENV FRONTEND_SSR_MODULE=/app/frontend/dist/server/entry-server.js
EXPOSE 15565
VOLUME ["/data"]
CMD ["bun", "dist/index.js"]
