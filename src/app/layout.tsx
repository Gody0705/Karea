import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { getLocale } from "@/lib/i18n/server";
import { SITE_URL } from "@/lib/seo";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  // Adresses officielles (canonical, aperçus de partage) toujours en https://www.livekarea.app
  metadataBase: new URL(SITE_URL),
  title: "Karea - Rencontres & Vidéo en Afrique",
  description: "L'application de rencontre authentique par appel vidéo en Afrique francophone et anglophone.",
  // Par défaut, aucune page n'est indexée : seules les pages publiques l'autorisent (voir src/lib/seo.ts)
  robots: { index: false, follow: false },
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Karea",
  },
  icons: {
    icon: [{ url: "/icons/karea-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  themeColor: "#E05A47",
};

import { ThemeProvider } from "@/contexts/ThemeContext";
import { SessionCookieKeeper } from "@/components/auth/SessionCookieKeeper";
import { INSTALL_CAPTURE_SCRIPT } from "@/lib/install";

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Langue réelle de la page (cookie, sinon langue du navigateur), lue par Google et les lecteurs d'écran
  const locale = await getLocale();

  return (
    <html lang={locale} className={`${geistSans.variable} ${geistMono.variable} min-h-screen antialiased`} suppressHydrationWarning>
      <head>
        <link rel="manifest" href="/manifest.json" />
        <meta name="mobile-web-app-capable" content="yes" />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var t = localStorage.getItem('karea_theme') || 'white-blue';
                  document.documentElement.setAttribute('data-theme', t);
                  if (t === 'black-orange' || t === 'black-purple') {
                    document.documentElement.classList.add('dark');
                    document.documentElement.classList.remove('light');
                  } else {
                    document.documentElement.classList.add('light');
                    document.documentElement.classList.remove('dark');
                  }
                } catch (e) {}
              })();
            `,
          }}
        />
        {/* Garde la fenêtre d'installation proposée par le navigateur pour le bouton « Installer Karea » */}
        <script dangerouslySetInnerHTML={{ __html: INSTALL_CAPTURE_SCRIPT }} />
      </head>
      <body className="min-h-screen flex flex-col bg-[var(--app-bg)] text-[var(--app-text-primary)] overflow-x-hidden">
        <ThemeProvider>
          {children}
        </ThemeProvider>
        {/* Safari : garde la session au-delà de 7 jours (cookies renvoyés par le serveur) */}
        <SessionCookieKeeper />
        {/* Nettoyage des anciens Service Workers (faux écran « hors ligne ») et de leurs caches.
            Seul /sw.js est gardé : il affiche les notifications et ne met aucune page en cache. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `
              if ('serviceWorker' in navigator) {
                navigator.serviceWorker.getRegistrations().then(function(registrations) {
                  for (var i = 0; i < registrations.length; i++) {
                    var r = registrations[i];
                    var w = r.active || r.waiting || r.installing;
                    var path = '';
                    try { path = w ? new URL(w.scriptURL).pathname : ''; } catch (e) {}
                    if (path === '/sw.js') { r.update().catch(function() {}); } else { r.unregister(); }
                  }
                });
                if ('caches' in window) {
                  caches.keys().then(function(names) {
                    for (var i = 0; i < names.length; i++) {
                      caches.delete(names[i]);
                    }
                  });
                }
              }
            `,
          }}
        />
      </body>
    </html>
  );
}
