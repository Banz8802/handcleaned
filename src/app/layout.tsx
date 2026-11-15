import type { Metadata } from "next";
import { Plus_Jakarta_Sans, Inter } from "next/font/google";
import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import ScrollToTopButton from "@/components/ui/ScrollToTopButton";
import WhatsAppButton from "@/components/ui/WhatsAppButton";
import JsonLd from "@/components/seo/JsonLd";
import { defaultSeoConfig, SITE_URL } from "@/lib/seo/seoConfig";
import { headers } from "next/headers";
import "./globals.css";

const plusJakartaSans = Plus_Jakarta_Sans({
  variable: "--font-heading",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
});

const inter = Inter({
  variable: "--font-body",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Hand Cleaned | Professional Cleaning Services Sydney",
    template: "%s | Hand Cleaned",
  },
  description:
    "Hand Cleaned offers professional home, Airbnb, end-of-lease and commercial cleaning services across Sydney, Australia.",
  keywords: defaultSeoConfig.defaultKeywords,
  authors: defaultSeoConfig.authors,
  creator: defaultSeoConfig.creator,
  publisher: defaultSeoConfig.publisher,
  formatDetection: {
    email: false,
    address: false,
    telephone: false,
  },
  openGraph: {
    type: "website",
    locale: defaultSeoConfig.locale,
    url: SITE_URL,
    siteName: defaultSeoConfig.siteName,
    title: "Hand Cleaned | Professional Cleaning Services Sydney",
    description:
      "Hand Cleaned offers professional home, Airbnb, end-of-lease and commercial cleaning services across Sydney, Australia.",
    images: [
      {
        url: `${SITE_URL}${defaultSeoConfig.defaultOgImage}`,
        width: 1200,
        height: 630,
        alt: "Hand Cleaned Sydney",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Hand Cleaned | Professional Cleaning Services Sydney",
    description:
      "Hand Cleaned offers professional home, Airbnb, end-of-lease and commercial cleaning services across Sydney, Australia.",
    images: [`${SITE_URL}${defaultSeoConfig.defaultOgImage}`],
  },
  icons: {
    icon: [
      {
        url: "/favicon.png",
        type: "image/png",
      },
    ],
    shortcut: "/favicon.png",
    apple: "/favicon.png",
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const headersList = await headers();
  const host = headersList.get("host") || "";
  const isAdminSubdomain = host.startsWith("admin.") || host.includes("admin.handcleaned");

  return (
    <html lang="en" className={`${plusJakartaSans.variable} ${inter.variable} h-full`}>
      <head>
        {/* Google Tag Manager Container Snippet (required in raw HTML for Search Console GTM verification) */}
        {/* eslint-disable-next-line @next/next/next-script-for-ga */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','GTM-P674NV9M');`,
          }}
        />
        {/* Direct Google Tag Manager / gtag script */}
        <script
          async
          src="https://www.googletagmanager.com/gtm.js?id=GTM-P674NV9M"
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());`,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col antialiased">
        {/* Google Tag Manager (noscript) for Search Console verification & fallback */}
        <noscript>
          <iframe
            src="https://www.googletagmanager.com/ns.html?id=GTM-P674NV9M"
            height="0"
            width="0"
            style={{ display: "none", visibility: "hidden" }}
          />
        </noscript>
        {!isAdminSubdomain && <JsonLd />}
        {!isAdminSubdomain && <Header />}
        {children}
        {!isAdminSubdomain && <Footer />}
        {!isAdminSubdomain && <ScrollToTopButton />}
        {!isAdminSubdomain && <WhatsAppButton />}
      </body>
    </html>
  );
}