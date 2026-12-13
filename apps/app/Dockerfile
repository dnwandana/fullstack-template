# syntax=docker/dockerfile:1

# ---- build stage ----
FROM node:26.15.0-alpine AS builder
WORKDIR /repo
# The Node 26 image has no pnpm. Install it with npm.
# Keep this version equal to "packageManager" in the root package.json.
RUN npm i -g pnpm@12.29.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/app/package.json apps/app/package.json
RUN pnpm install --filter @fullstack/app --frozen-lockfile
COPY apps/app apps/app
# Vite bakes this value into the bundle. A new value needs a new image.
ARG VITE_API_BASE_URL=/api
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
# The build runs vue-tsc -b first, so a type error stops the image build.
RUN pnpm --filter @fullstack/app build

# ---- runtime stage ----
FROM nginx:1.30-alpine
COPY apps/app/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=builder /repo/apps/app/dist /usr/share/nginx/html
EXPOSE 80
