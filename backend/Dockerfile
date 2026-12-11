FROM node:20-alpine AS builder

RUN apk add --no-cache openssl libc6-compat

WORKDIR /app

COPY package*.json ./
COPY prisma ./prisma/

RUN npm install

COPY . .

RUN npx prisma generate
RUN npm run build

FROM node:20-alpine AS runner

RUN apk add --no-cache openssl libc6-compat

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=4000

COPY package*.json ./
COPY prisma ./prisma/

RUN npm install --omit=dev
RUN npx prisma generate

COPY --from=builder /app/dist ./dist

# Tạo thư mục lưu file ảnh upload
RUN mkdir -p uploads

EXPOSE 4000

CMD ["sh", "-c", "until npx prisma db push --accept-data-loss; do echo 'Waiting for database...'; sleep 2; done; node dist/main.js"]
