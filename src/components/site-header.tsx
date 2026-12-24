// Üst menü: odadaki oyun konsolunun ön yüzü (console-bar.css). Menü bağlantıları kasetlerdir,
// altındaki ışık şeridi öne çıkan etkinliğin aşamasına göre renk değiştirir. Bağlantılar ve aşama
// veritabanından gelir; giriş yapan kullanıcı okunmamış bildirim sayısını görür.
// Dar ekranlarda menü, kaset tepsisine dönüşür (mobile-menu.tsx). Geri sayım ana sayfadaki odada, TV'nin üstündedir.

import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { getCurrentSession } from "@/lib/auth/server";
import { getRoleView } from "@/modules/accounts/role-view";
import { currentPhase } from "@/modules/events/phases";
import { getFeaturedEvent } from "@/modules/events/queries";
import { unreadCount } from "@/modules/notify/service";
import { MobileMenu } from "./mobile-menu";
import { NavLinkList, NavLinks } from "./nav-links";
import { mainNav, studioZones, type FeaturedRef, type NavLink } from "./site-links";
import { ThemeToggle } from "./theme-toggle";
import "./console-bar.css";

const STATIC_NAV: NavLink[] = mainNav(null);

export function SiteHeader() {
  return (
    <header className="kb">
      <div className="kb-ic">
        <Suspense fallback={<NavLinkList links={STATIC_NAV} />}>
          <FeaturedNav />
        </Suspense>
        <Suspense fallback={<MenuPlaceholder />}>
          <FeaturedMobileNav />
        </Suspense>
        <div className="kb-sag">
          <ThemeToggle />
          <Suspense fallback={<SignInLink />}>
            <UserLinks />
          </Suspense>
        </div>
      </div>
      <Suspense fallback={<PhaseLight phase={null} />}>
        <FeaturedPhaseLight />
      </Suspense>
    </header>
  );
}

async function featuredRef(): Promise<FeaturedRef | null> {
  await connection();
  const featured = await getFeaturedEvent();
  if (!featured) return null;
  return { slug: featured.slug, openPhase: currentPhase(featured.phases, new Date()), timelineVisible: featured.timelineVisible };
}

/** Görevlinin menüdeki ana işi (ziyaretçi ve öğrencide null): giriş yapan kişinin rol görünümünden. */
async function staffJob() {
  const view = await getRoleView();
  return view.studentNav ? null : view.primary;
}

async function FeaturedNav() {
  const [ref, job] = await Promise.all([featuredRef(), staffJob()]);
  return <NavLinks links={mainNav(ref, job)} />;
}

async function FeaturedMobileNav() {
  const [ref, job] = await Promise.all([featuredRef(), staffJob()]);
  return <MobileMenu links={mainNav(ref, job)} zones={studioZones(ref, job)} />;
}

async function FeaturedPhaseLight() {
  const ref = await featuredRef();
  return <PhaseLight phase={ref?.openPhase ?? null} />;
}

/** Barın altındaki ışık şeridi: kasetlerin girdiği yarık; rengi aşamadan gelir. */
function PhaseLight({ phase }: { phase: FeaturedRef["openPhase"] }) {
  return <span className="kb-led" data-asama={phase ?? undefined} aria-hidden />;
}

/** Menü verisi gelene kadar aynı yerde duran (henüz açılmayan) düğme; düzen kaymaz. */
function MenuPlaceholder() {
  return (
    <span aria-hidden className="kb-tus kb-menu">
      <span className="burger-lines">
        <i />
        <i />
        <i />
      </span>
      Menü
    </span>
  );
}

function SignInLink() {
  return (
    <Link className="kb-tus kb-basla" href="/giris">
      <span className="kb-1p" aria-hidden>
        1P
      </span>
      Oyuncu Girişi
    </Link>
  );
}

async function UserLinks() {
  const session = await getCurrentSession();
  if (!session) return <SignInLink />;
  const unread = await unreadCount(session.user.id);
  const name = session.user.name;
  return (
    <>
      <Link href="/bildirimler" className="kb-tus" aria-label={`Bildirimler, ${unread} okunmamış`}>
        <svg viewBox="0 0 8 8" fill="currentColor" shapeRendering="crispEdges" aria-hidden>
          <path d="M3 0h2v1h1v1h1v3h1v1H0V5h1V2h1V1h1zM3 7h2v1H3z" />
        </svg>
        {unread > 0 && (
          <span className="kb-rozet" aria-hidden>
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </Link>
      <Link href="/belgelerim" className="kb-tus kb-belge" aria-label="Belgelerim" title="Belgelerim">
        <svg viewBox="0 0 8 8" fill="currentColor" fillRule="evenodd" shapeRendering="crispEdges" aria-hidden>
          <path d="M1 0h4v1h1v1h1v6H1zM2 3h4v1H2zM2 5h4v1H2z" />
        </svg>
      </Link>
      {/* Yer dar olduğunda yalnızca "1P" görünür; ad ekran okuyucuya aria-label ile söylenir. */}
      <Link className="kb-tus kb-oyuncu" href="/panel" aria-label={`Panel: ${name}`}>
        {/* "1P" yazısı console-bar.css'ten gelir; böylece görünen yazı tuşun adıyla çelişmez. */}
        <span className="kb-1p" aria-hidden />
        <span className="kb-oyuncu-ad">{name}</span>
      </Link>
    </>
  );
}
