# Üretim imajı: Google Cloud Run (önerilen; cloudbuild.yaml, scripts/gcp-yayin.sh), Render, Railway, Fly.io
# ya da herhangi bir Docker sunucusunda aynı şekilde çalışır.
#   docker build --build-arg APP_URL=https://gamejam.ornek.com -t gamejam .
#   docker run --env-file .env.production -p 3000:3000 gamejam
# Gizli anahtarlar imaja girmez; çalışırken ortam değişkeniyle verilir (docs/deployment.md).

FROM node:24-bookworm-slim AS build
WORKDIR /app
# Prisma OpenSSL ister; slim imajda yoksa "OpenSSL bulunamadı" uyarısı verir ve uygun motoru seçemez.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
# Prisma istemcisi kurulumda üretilir (postinstall), bu yüzden şema önce kopyalanır.
COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY prisma.config.ts* ./
RUN npm ci
COPY . .
# Derleme yalnızca değişkenlerin biçimini denetler, bağlanmaz. Buradaki değerler yer tutucudur ve imajda
# kalmaz; APP_URL ise sayfalara gömülebileceği için gerçek adres verilir.
ARG APP_URL=http://localhost:3000
ENV APP_URL=$APP_URL \
    DATABASE_URL=postgresql://derleme:derleme@127.0.0.1:5432/derleme \
    S3_ENDPOINT=http://127.0.0.1:9000 S3_REGION=auto S3_ACCESS_KEY=derleme S3_SECRET_KEY=derleme \
    S3_BUCKET_PUBLIC=derleme S3_BUCKET_PRIVATE=derleme \
    SMTP_HOST=localhost SMTP_PORT=25 MAIL_FROM=derleme@localhost \
    NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:24-bookworm-slim AS run
WORKDIR /app
# Çalışma aşamasında da: Prisma için OpenSSL, Supabase gibi TLS bağlantıları için güncel kök sertifikalar.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000
# Yedek bu imajdan değil, sunucu sürümüyle aynı pg_dump bulunan bir makineden ya da zamanlanmış iş akışından
# alınır (docs/backup.md).
COPY --from=build --chown=node:node /app ./
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
# Açılışta bekleyen migrasyonlar uygulanır (idempotent), sonra sunucu başlar.
CMD ["sh", "-c", "npx prisma migrate deploy && npx next start -p ${PORT}"]
