FROM node:24-alpine AS build

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
ARG VITE_CARD_ACCESS_MODE=restricted
ENV VITE_CARD_ACCESS_MODE=$VITE_CARD_ACCESS_MODE
RUN npm run lint && npm run build

FROM nginxinc/nginx-unprivileged:stable-alpine

COPY deploy/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist/ /usr/share/nginx/html/

EXPOSE 8080
