# syntax=docker/dockerfile:1

# ---- build stage ----
FROM node:26.15.0-alpine AS build
WORKDIR /repo
# The Node 26 image has no pnpm. Install it with npm.
# Keep this version equal to "packageManager" in the root package.json.
RUN npm i -g pnpm@12.29.0
# Copy the manifests first, so that Docker can cache the install layer.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json
# The lockfile is the version pin. The install stops when the lockfile is out of date.
RUN pnpm install --filter @fullstack/api... --frozen-lockfile
COPY apps/api apps/api
RUN pnpm --filter @fullstack/api build
# "files" in apps/api/package.json selects what deploy copies: dist/ and drizzle/.
RUN pnpm --filter @fullstack/api deploy --prod /prod

# ---- runtime stage ----
FROM node:26.15.0-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /prod ./
USER node
EXPOSE 3000
# Liveness only. The worker service replaces this check in compose (port 3001).
HEALTHCHECK --interval=10s --timeout=5s --retries=3 \
  CMD wget -qO- http://localhost:3000/health || exit 1
# Migrations never run automatically. Run "node dist/migrate.js" as a release step.
CMD ["node", "dist/main.js"]
