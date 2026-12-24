#!/usr/bin/env bash
# Google Cloud Run'a yayın (Cloud Shell'de, deponun kök klasöründe çalıştırılır):
#   bash scripts/gcp-yayin.sh
#
# 1. Ayarları ~/gamejam-env.yaml dosyasından okur (Cloud Run --env-vars-file biçimi, docs/deployment.md).
#    Dosya yoksa ya da içinde DOLDUR kelimesi kalmışsa durur.
# 2. İmajı Cloud Build ile derler (cloudbuild.yaml); etiket commit kimliğidir.
# 3. Aynı imajla iki servisi yayınlar: gamejam (ana site) ve gamejam-oyun (HTML5 oyunların ayrı adresi).
# 4. İki adresin /api/health yanıtını bekler ve sonucu yazar.
# 5. Artifact Registry'deki eski imajlardan son ikisi dışındakileri siler.
#
# Gizli değerler ekrana yazılmaz: dosyadan yalnızca APP_URL okunur, gerisi doğrudan Cloud Run'a gider.

set -euo pipefail

REGION="europe-west1"
REPO_NAME="gamejam"
IMAGE_NAME="site"
ENV_FILE="${HOME}/gamejam-env.yaml"
SERVICES=(gamejam gamejam-oyun)

dur() {
  echo "HATA: $*" >&2
  exit 1
}

[ -f "$ENV_FILE" ] || dur "$ENV_FILE bulunamadı. docs/deployment.md'deki örnekten oluşturun."
if grep -q "DOLDUR" "$ENV_FILE"; then
  dur "$ENV_FILE içinde doldurulmamış değer var (DOLDUR). Hepsini doldurup yeniden çalıştırın."
fi

PROJECT_ID="$(gcloud config get-value project 2>/dev/null)"
[ -n "$PROJECT_ID" ] || dur "Proje seçili değil: gcloud config set project PROJE_KIMLIGI"

# APP_URL derleme argümanıdır (sayfalara gömülebilir). Tırnaklar ve sondaki / atılır.
APP_URL="$(sed -n 's/^APP_URL:[[:space:]]*//p' "$ENV_FILE" | head -n 1 | tr -d "\"'" | sed 's:/*$::')"
[ -n "$APP_URL" ] || dur "$ENV_FILE içinde APP_URL yok."

git rev-parse --is-inside-work-tree >/dev/null 2>&1 || dur "Bu betik deponun içinde çalıştırılmalı."
TAG="$(git rev-parse --short HEAD)"
if [ -n "$(git status --porcelain)" ]; then
  echo "Uyarı: çalışma alanında commit'lenmemiş değişiklik var; imaj bunlarla derlenir, etiket $TAG olur."
fi

REPO="${REGION}-docker.pkg.dev/${PROJECT_ID}/${REPO_NAME}/${IMAGE_NAME}"
IMAGE="${REPO}:${TAG}"

gcloud artifacts repositories describe "$REPO_NAME" --location "$REGION" >/dev/null 2>&1 \
  || dur "Artifact Registry deposu yok. Bir kez oluşturun: gcloud artifacts repositories create $REPO_NAME --repository-format=docker --location=$REGION"

echo "==> Derleniyor: $IMAGE (APP_URL=$APP_URL)"
gcloud builds submit --config cloudbuild.yaml --substitutions="_APP_URL=${APP_URL},_TAG=${TAG}" .

for service in "${SERVICES[@]}"; do
  echo "==> Yayınlanıyor: $service"
  gcloud run deploy "$service" \
    --image "$IMAGE" \
    --region "$REGION" \
    --port 3000 \
    --memory 1Gi \
    --cpu 1 \
    --min-instances 0 \
    --max-instances 1 \
    --timeout 300 \
    --allow-unauthenticated \
    --env-vars-file "$ENV_FILE" \
    --quiet
done

echo "==> Sağlık denetimi"
failed=0
for service in "${SERVICES[@]}"; do
  url="$(gcloud run services describe "$service" --region "$REGION" --format='value(status.url)')"
  status="yanıt yok"
  # Soğuk başlangıç ve açılıştaki migrasyon için en fazla ~3 dakika beklenir.
  for _ in $(seq 1 36); do
    if body="$(curl --silent --show-error --fail --max-time 10 "${url}/api/health" 2>/dev/null)"; then
      status="$body"
      break
    fi
    sleep 5
  done
  echo "$service  ${url}/api/health  →  $status"
  case "$status" in
    *'"status":"ok"'*) ;;
    *) failed=1 ;;
  esac
done

echo "==> Eski imajlar temizleniyor (son ikisi kalır)"
mapfile -t old < <(gcloud artifacts docker images list "$REPO" --sort-by=~UPDATE_TIME --format='value(version)' | tail -n +3)
for digest in "${old[@]}"; do
  [ -n "$digest" ] || continue
  echo "Siliniyor: ${REPO}@${digest}"
  gcloud artifacts docker images delete "${REPO}@${digest}" --delete-tags --quiet
done

if [ "$failed" -ne 0 ]; then
  dur "En az bir servis sağlıklı yanıt vermedi. Kayıtlar: gcloud run services logs read SERVIS --region $REGION"
fi
echo "Yayın tamam: $TAG"
