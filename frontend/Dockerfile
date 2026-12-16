# ─── Stage 1: Build ──────────────────────────────────────────────────────────
FROM node:22-alpine AS build
WORKDIR /app

# Backend URL als Build Argument
ARG REACT_APP_BACKEND_URL
ENV REACT_APP_BACKEND_URL=$REACT_APP_BACKEND_URL

# The temporary mirror entry (/?mirror=<slug>, until the cutover) is compiled in only when asked for: off by default, so a real
# deployment has no such entry. Only docker-compose.ci.yml (the E2E build) turns it on.
ARG REACT_APP_ENABLE_MIRROR_ROUTE=false
ENV REACT_APP_ENABLE_MIRROR_ROUTE=$REACT_APP_ENABLE_MIRROR_ROUTE

COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile

COPY . .
# Avoids an inline runtime script in index.html — required for CSP script-src 'self' (no 'unsafe-inline').
ENV INLINE_RUNTIME_CHUNK=false
RUN yarn build

# ─── Stage 2: Serve mit nginx ────────────────────────────────────────────────
FROM nginx:alpine
COPY --from=build /app/build /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
