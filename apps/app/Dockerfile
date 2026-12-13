# syntax=docker/dockerfile:1

# ---- build stage ----
FROM node:26.15.0-alpine AS builder
WORKDIR /repo
# The Node 26 image has no pnpm. Install it with npm.
# Keep this version equal to "packageManager" in the root package.json.
RUN npm i -g pnpm@12.29.0
# Copy the manifests only. A source change does not invalidate the install layer.
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/app/package.json apps/app/package.json
# The pnpm store is a BuildKit cache mount. It stays between builds, so a changed lockfile
# downloads only the changed packages. The store is not in any image layer.
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --filter @fullstack/app --frozen-lockfile --store-dir /pnpm/store
# Copy only the build inputs. nginx.conf, the lint config, and the Vitest config stay out,
# so a change to them does not run the Vite build again. Add a new build input here.
COPY apps/app/index.html apps/app/env.d.ts apps/app/vite.config.ts apps/app/tsconfig*.json apps/app/
COPY apps/app/public apps/app/public
COPY apps/app/src apps/app/src
# Vite bakes this value into the bundle. A new value needs a new image.
ARG VITE_API_BASE_URL=/api
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
# The build runs vue-tsc -b first, so a type error in the app code stops the image build.
# The root .dockerignore removes the tests. "pnpm typecheck" checks them outside Docker.
RUN pnpm --filter @fullstack/app build

# ---- runtime stage ----
FROM nginx:1.30-alpine
COPY apps/app/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /repo/apps/app/dist /usr/share/nginx/html
EXPOSE 80
