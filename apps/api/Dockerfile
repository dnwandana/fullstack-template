# syntax=docker/dockerfile:1

# ---- base stage: Node and pnpm ----
FROM node:26.15.0-alpine AS base
WORKDIR /repo
# The Node 26 image has no pnpm. Install it with npm.
# Keep this version equal to "packageManager" in the root package.json.
RUN npm i -g pnpm@12.29.0
# Copy the manifests only. A source change does not invalidate the install layers.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/api/package.json apps/api/package.json

# ---- production dependencies stage ----
# This stage does not read the source, so a source change keeps its layer in the cache.
# It runs in parallel with the build stage.
FROM base AS prod-deps
# The lockfile is the version pin. The command stops when the lockfile is out of date.
# pnpm deploy resolves the dependencies again and downloads them on each run, also with a
# full store. This step runs only when a manifest or the lockfile changes.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm --filter @fullstack/api deploy --prod --frozen-lockfile --store-dir /pnpm/store /prod

# ---- build stage ----
FROM base AS build
# The pnpm store is a BuildKit cache mount. It stays between builds, so a changed lockfile
# downloads only the changed packages. The store is not in any image layer.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --filter @fullstack/api... --frozen-lockfile --store-dir /pnpm/store
# Copy only the build inputs. Tests, Vitest configs, and openapi.json stay out, so a change
# to them does not run the build again. The root .dockerignore removes the *.spec.ts files.
COPY apps/api/nest-cli.json apps/api/tsconfig.json apps/api/tsconfig.build.json apps/api/
COPY apps/api/src apps/api/src
RUN pnpm --filter @fullstack/api build

# ---- runtime stage ----
FROM node:26.15.0-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
# The layers go from the least frequent change to the most frequent change. A source change
# replaces only the dist/ layer, so a push or a pull moves only that layer.
# The SQLite file lives here (DATABASE_URL=file:/app/data/app.db). A new named volume copies
# the owner and the mode of this folder on its first mount.
RUN mkdir /app/data && chown node:node /app/data && chmod 700 /app/data
# pnpm deploy writes a package.json with pinned versions and no devDependencies.
COPY --from=prod-deps /prod/node_modules ./node_modules
COPY --from=prod-deps /prod/package.json ./
COPY apps/api/drizzle ./drizzle
COPY apps/api/drizzle-sqlite ./drizzle-sqlite
COPY --from=build /repo/apps/api/dist ./dist
USER node
EXPOSE 3000
# Liveness, not readiness: a datastore outage must not make Docker restart the process.
# This is the only api healthcheck. The compose worker service replaces it (port 3001).
HEALTHCHECK --interval=10s --timeout=5s --retries=3 \
  CMD wget -qO- http://localhost:3000/health || exit 1
# Migrations never run automatically. Run "node dist/migrate.js" as a release step.
CMD ["node", "dist/main.js"]
