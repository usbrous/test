FROM node:20-alpine AS builder
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9 --activate
COPY package.json pnpm-lock.yaml* ./
COPY prisma ./prisma/
RUN pnpm install --frozen-lockfile
COPY tsconfig.json ./
COPY src ./src/
RUN pnpm build
RUN pnpm prisma generate

FROM node:20-alpine
WORKDIR /app
RUN corepack enable && corepack prepare pnpm@9 --activate
COPY package.json pnpm-lock.yaml* ./
COPY prisma ./prisma/
RUN pnpm install --frozen-lockfile --prod
RUN pnpm prisma generate
COPY --from=builder /app/dist ./dist/
EXPOSE 4000
USER node
CMD ["node", "dist/index.js"]
