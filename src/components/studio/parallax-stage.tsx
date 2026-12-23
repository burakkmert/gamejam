"use client";

// Stüdyo sahnesinin istemci katmanı:
// 1. Parallax: fare sahnede gezinirken --px / --py değişkenleri -1…1 arasında ayarlanır;
//    camdan görünen manzaranın katmanları farklı hızda kayar (studio.css).
// 2. Odaya giriş (sinematik "kapıdan girme"):
//    a) Kamera tıklanan bölüme hızlanarak yaklaşır; ekranın kenarları bölümün etrafında
//       daire şeklinde kararır (iris kapanır).
//    b) Karanlıkta "Odaya giriliyor…" yazısıyla yeni sayfa beklenir.
//    c) Oda sayfasında iris ortadan açılır ve oda öne doğru gelir (rooms.css): hareket ileri sürer.
//    Yeni sekmede açma (Ctrl/Cmd/orta tık) ve "hareketi azalt" tercihinde animasyon yapılmaz.
//    Geri tuşuyla dönüldüğünde sahne eski hâline döner.
// 3. Odadan dönüş: oda sayfası oturuma hangi odada olunduğunu yazar. Stüdyo açılınca o odanın
//    içinden başlar, iris açılır ve kamera geriye doğru uzaklaşarak bütün stüdyoyu gösterir.

import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { RETURN_KEY } from "./room-return";

const ZOOM_MS = 800;
const RETURN_MS = 1000;
const VEIL_ID = "room-transition-veil";

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Sahneyi yakınlaşmadan önceki hâline döndürür (geri gelindiğinde ya da sayfa gizlenirken). */
function resetStage(stage: HTMLDivElement | null) {
  if (!stage) return;
  for (const prop of ["transform", "transform-origin", "transition", "filter", "position", "z-index", "overflow"]) {
    stage.style.removeProperty(prop);
  }
  stage.style.setProperty("--px", "0");
  stage.style.setProperty("--py", "0");
  document.documentElement.style.overflow = "";
}

/** Bölümü ekranın ortasına getirip ekranı dolduracak kadar büyüten dönüşüm. */
function zoomInto(stage: HTMLDivElement, target: DOMRect) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const stageBox = stage.getBoundingClientRect();
  const cx = target.left + target.width / 2;
  const cy = target.top + target.height / 2;
  const scale = Math.min(7, Math.max(2.2, Math.min(vw / target.width, vh / target.height) * 1.6));
  return {
    cx,
    cy,
    origin: `${cx - stageBox.left}px ${cy - stageBox.top}px`,
    transform: `translate(${vw / 2 - cx}px, ${vh / 2 - cy}px) scale(${scale})`,
  };
}

function takeReturnZone(): string | null {
  try {
    const zone = sessionStorage.getItem(RETURN_KEY);
    sessionStorage.removeItem(RETURN_KEY);
    return zone;
  } catch {
    return null;
  }
}

// Ana sayfanın sahnesi önce iskelet hâliyle, veriler gelince yeniden çizilir (Suspense). Dönüş animasyonu
// bu değişime dayanıklı olsun diye başlangıç anı modülde tutulur; yeni sahne kaldığı yerden devam eder.
let returning: { zone: string; start: number } | null = null;

function finishReturn() {
  returning = null;
  document.getElementById(VEIL_ID)?.remove();
  document.documentElement.style.overflow = "";
}

/** Odadan dönüş: sahne odanın içinden başlar, karanlık iris açılırken kamera geri çekilir. */
function leaveRoom(stage: HTMLDivElement, state: { zone: string; start: number }) {
  const zone = stage.querySelector(`a.zone[data-zone="${state.zone}"]`);
  if (!zone) return finishReturn();
  document.documentElement.classList.remove("room-leaving");
  document.documentElement.style.overflow = "hidden";
  const z = zoomInto(stage, zone.getBoundingClientRect());
  const elapsed = Math.min(RETURN_MS, performance.now() - state.start);
  const ease = "cubic-bezier(0.16, 1, 0.3, 1)";

  stage.style.transformOrigin = z.origin;
  stage.style.position = "relative";
  stage.style.zIndex = "60";
  const camera = stage.animate(
    [
      { transform: z.transform, filter: "brightness(1.2) blur(1.5px)" },
      { transform: "none", filter: "none" },
    ],
    { duration: RETURN_MS, easing: ease },
  );
  camera.currentTime = elapsed;
  camera.onfinish = () => {
    resetStage(stage);
    if (returning === state) finishReturn();
  };

  // Perde tek sefer kurulur; sahne yeniden çizilse de aynı perde açılmaya devam eder.
  if (document.getElementById(VEIL_ID)) return;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const veil = document.createElement("div");
  veil.id = VEIL_ID;
  veil.setAttribute("aria-hidden", "true");
  veil.style.cssText = "position:fixed;inset:0;z-index:70;pointer-events:none;overflow:hidden";
  const iris = document.createElement("div");
  const end = Math.hypot(Math.max(z.cx, vw - z.cx), Math.max(z.cy, vh - z.cy)) * 2.4;
  iris.style.cssText =
    "position:absolute;border-radius:50%;transform:translate(-50%,-50%);box-shadow:0 0 0 300vmax var(--background), inset 0 0 60px 30px var(--background)";
  veil.append(iris);
  document.body.appendChild(veil);
  // İris büyürken bölümün stüdyodaki gerçek yerine kayar: kamera ile birlikte geri çekilir.
  const open = iris.animate(
    [
      { left: `${vw / 2}px`, top: `${vh / 2}px`, width: "0px", height: "0px" },
      { left: `${z.cx}px`, top: `${z.cy}px`, width: `${end}px`, height: `${end}px` },
    ],
    { duration: RETURN_MS * 0.85, easing: ease, fill: "forwards" },
  );
  open.currentTime = elapsed;
  window.setTimeout(() => {
    if (returning === state) finishReturn();
  }, RETURN_MS + 400 - elapsed);
}

export function ParallaxStage({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const frame = useRef(0);
  const entering = useRef(false);
  const router = useRouter();

  // Sayfa yeniden görünür olduğunda (geri tuşu, önbellekten dönüş) sahne sıfırlanır.
  useEffect(() => {
    const stage = ref.current;
    entering.current = false;
    resetStage(stage);
    // Dokunulan oda kartı da eski hâline döner (ana sayfa önbellekten geri geldiğinde).
    stage?.closest("figure")?.querySelectorAll("a[data-room][style]").forEach((a) => a.removeAttribute("style"));
    const fresh = takeReturnZone();
    if (fresh && !reducedMotion()) returning = { zone: fresh, start: performance.now() };
    if (returning && performance.now() - returning.start < RETURN_MS && stage) leaveRoom(stage, returning);
    else finishReturn();
    const onShow = () => {
      entering.current = false;
      resetStage(ref.current);
      document.getElementById(VEIL_ID)?.remove();
    };
    window.addEventListener("pageshow", onShow);
    return () => {
      window.removeEventListener("pageshow", onShow);
      resetStage(stage);
    };
  }, []);

  function onMove(e: React.PointerEvent<HTMLDivElement>) {
    const el = ref.current;
    if (!el || entering.current || reducedMotion()) return;
    const { clientX, clientY } = e;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const box = el.getBoundingClientRect();
      el.style.setProperty("--px", (((clientX - box.left) / box.width) * 2 - 1).toFixed(3));
      el.style.setProperty("--py", (((clientY - box.top) / box.height) * 2 - 1).toFixed(3));
      // Arkadaki kampüs manzarası da çok az, ters yöne kayar.
      document.documentElement.style.setProperty("--cpx", el.style.getPropertyValue("--px"));
      document.documentElement.style.setProperty("--cpy", el.style.getPropertyValue("--py"));
    });
  }

  function onLeave() {
    if (entering.current) return;
    ref.current?.style.setProperty("--px", "0");
    ref.current?.style.setProperty("--py", "0");
  }

  /** Bölümün üzerine gelince hedef sayfa önceden yüklenir; giriş animasyonu bitince bekletmez. */
  function onOver(e: React.PointerEvent<HTMLDivElement>) {
    const href = (e.target as Element).closest?.("a.zone")?.getAttribute("href");
    if (href) router.prefetch(href);
  }

  function onClick(e: React.MouseEvent<HTMLDivElement>) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const zone = (e.target as Element).closest?.("a.zone");
    const href = zone?.getAttribute("href");
    const el = ref.current;
    if (!zone || !href || !el || entering.current || reducedMotion()) return;
    e.preventDefault();
    enterRoom(el, zone.getBoundingClientRect(), href);
  }

  function enterRoom(stage: HTMLDivElement, target: DOMRect, href: string, card?: HTMLElement) {
    entering.current = true;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    // Bölüm ekranı taşacak kadar büyütülür: kamera odanın içine girer.
    const zoom = zoomInto(stage, target);
    const cx = card ? target.left + target.width / 2 : zoom.cx;
    const cy = card ? target.top + target.height / 2 : zoom.cy;
    const { origin, transform } = zoom;
    const mover = card ?? stage;

    if (card) {
      card.style.transition = `transform ${ZOOM_MS}ms cubic-bezier(0.5, 0, 0.2, 1), box-shadow ${ZOOM_MS}ms ease`;
      card.style.position = "relative";
      card.style.zIndex = "60";
      card.style.boxShadow = "0 0 0 2px #bef264, 0 0 40px 4px rgba(190,242,100,.45)";
    } else {
      stage.style.transformOrigin = origin;
      stage.style.transition = `transform ${ZOOM_MS}ms cubic-bezier(0.7, 0, 0.84, 0), filter ${ZOOM_MS}ms ease-in`;
      stage.style.position = "relative";
      stage.style.zIndex = "60";
      stage.style.overflow = "visible";
    }
    stage.style.setProperty("--px", "0");
    stage.style.setProperty("--py", "0");
    document.documentElement.style.overflow = "hidden";

    // İris: hedef bölümün merkezinde, kenarlardan içeri kapanan karanlık bir daire.
    const veil = document.createElement("div");
    veil.id = VEIL_ID;
    veil.setAttribute("aria-hidden", "true");
    veil.style.cssText = "position:fixed;inset:0;z-index:70;pointer-events:none;overflow:hidden";
    const iris = document.createElement("div");
    const start = Math.hypot(Math.max(cx, vw - cx), Math.max(cy, vh - cy)) * 2.2;
    iris.style.cssText = [
      "position:absolute",
      `left:${cx}px`,
      `top:${cy}px`,
      `width:${start}px`,
      `height:${start}px`,
      "border-radius:50%",
      "transform:translate(-50%,-50%)",
      "box-shadow:0 0 0 300vmax var(--background), inset 0 0 60px 30px var(--background)",
      `transition:width ${ZOOM_MS * 0.75}ms cubic-bezier(0.6,0,0.9,0.4) ${ZOOM_MS * 0.25}ms, height ${ZOOM_MS * 0.75}ms cubic-bezier(0.6,0,0.9,0.4) ${ZOOM_MS * 0.25}ms`,
    ].join(";");
    // Sayfa hemen açılmazsa (ilk derleme, yavaş bağlantı) karanlıkta hareketli bir yükleme göstergesi çıkar.
    const ink = document.documentElement.classList.contains("dark") ? "#bef264" : "#4d7c0f";
    const note = document.createElement("div");
    note.setAttribute("role", "status");
    note.style.cssText = `position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:flex;flex-direction:column;align-items:center;gap:10px;color:${ink};opacity:0;transition:opacity 260ms ease ${ZOOM_MS + 250}ms`;
    note.innerHTML =
      '<span style="display:flex;gap:4px">' +
      [0, 1, 2, 3, 4]
        .map((i) => `<i style="width:8px;height:8px;background:currentColor;animation:gj-load 900ms ${i * 120}ms steps(2) infinite"></i>`)
        .join("") +
      '</span><span style="font:500 13px var(--font-pixelify),sans-serif;letter-spacing:.08em">Odaya giriliyor…</span>';
    if (!document.getElementById("gj-load-kf")) {
      const kf = document.createElement("style");
      kf.id = "gj-load-kf";
      kf.textContent = "@keyframes gj-load{0%{opacity:.2;transform:translateY(0)}50%{opacity:1;transform:translateY(-4px)}}";
      document.head.appendChild(kf);
    }
    veil.append(iris, note);
    document.body.appendChild(veil);

    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (card) mover.style.transform = "scale(1.12)";
        else {
          stage.style.transform = transform;
          stage.style.filter = "brightness(1.2) saturate(1.15) blur(1px)";
        }
        iris.style.width = "0px";
        iris.style.height = "0px";
        note.style.opacity = "1";
      }),
    );

    // Yaklaşma bitince sayfa açılır. Oda sayfası kendi irisini karanlıktan başlatır;
    // o çizilir çizilmez bu perde kaldırılır (arada aydınlık bir kare görünmez).
    // Yönlendirme (ör. giriş sayfasına) olsa da adres değişince perde kalkar. Sayfa hiç açılmazsa
    // en geç 20 saniyede sahne eski hâline döner; ekran karanlıkta ya da yakınlaşmış kalmaz.
    const fromPath = window.location.pathname;
    const fadeVeil = () => {
      veil.style.transition = "opacity 320ms ease-out";
      veil.style.opacity = "0";
      window.setTimeout(() => veil.remove(), 360);
      document.documentElement.style.overflow = "";
    };
    window.setTimeout(() => {
      router.push(href);
      const started = Date.now();
      const lift = () => {
        if (window.location.pathname !== fromPath) return void window.setTimeout(fadeVeil, 60);
        if (Date.now() - started < 20000) return void window.setTimeout(lift, 40);
        entering.current = false;
        resetStage(stage);
        if (card) card.removeAttribute("style");
        fadeVeil();
      };
      lift();
    }, ZOOM_MS);
  }

  // Telefondaki oda kartları sahnenin dışındadır; kart dokunuşunda kartın kendisi öne gelir ve iris onun etrafında kapanır.
  const enterRef = useRef<typeof enterRoom | null>(null);
  useEffect(() => {
    enterRef.current = enterRoom;
  });
  useEffect(() => {
    const onCardClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const card = (e.target as Element).closest?.("a[data-room]");
      const stage = ref.current;
      const href = card?.getAttribute("href");
      if (!card || !href || !stage || entering.current || reducedMotion()) return;
      if (!stage.closest("figure")?.contains(card)) return;
      e.preventDefault();
      enterRef.current?.(stage, card.getBoundingClientRect(), href, card as HTMLElement);
    };
    document.addEventListener("click", onCardClick);
    return () => document.removeEventListener("click", onCardClick);
  }, []);

  return (
    <div
      ref={ref}
      className={className}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
      onPointerOver={onOver}
      onClick={onClick}
    >
      {children}
    </div>
  );
}
