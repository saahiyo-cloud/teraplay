# Build stage — Vite bakes VITE_* env into the static bundle
FROM node:20-alpine AS build
WORKDIR /app

ARG VITE_BACKEND_URL=/backend
ENV VITE_BACKEND_URL=$VITE_BACKEND_URL

COPY package.json package-lock.json ./
RUN npm install --no-fund --no-audit

COPY . .
RUN npm run build

# Runtime — static files only (no Node process)
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 80
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1

CMD ["nginx", "-g", "daemon off;"]
