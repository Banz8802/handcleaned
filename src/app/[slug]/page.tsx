import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { LandingPageRenderer } from "@/components/landing-pages/LandingPageRenderer";
import type { LandingPageDraft } from "@/lib/landing-pages/landingPages";
import { SITE_URL } from "@/lib/seo/seoConfig";
import { getAdminSession } from "@/services/adminAuthService";
import {
  getAdminLandingPageRecordBySlug,
  getPublishedLandingPage,
  getPublishedLandingPageRedirect,
} from "@/services/landingPageService";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ preview?: string | string[] }>;
};

function getCanonicalUrl(slug: string, value: string): string {
  return value.trim() || new URL(`/${slug}`, SITE_URL).toString();
}

async function getDraftPreview(slug: string): Promise<LandingPageDraft | null> {
  const session = await getAdminSession();
  if (!session.authenticated) return null;

  const result = await getAdminLandingPageRecordBySlug(slug);
  if (result.error) throw new Error(result.error);
  return result.data?.draft_data ?? null;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { slug } = await params;
  const { preview } = await searchParams;
  const isDraftPreview = preview === "draft";
  const page = isDraftPreview
    ? await getDraftPreview(slug)
    : await getPublishedLandingPage(slug);
  if (!page) {
    return {
      title: "Page not found",
      robots: {
        index: false,
        follow: false,
        googleBot: { index: false, follow: false },
      },
    };
  }

  const { seo, hero } = page.content;
  const title = seo.title.trim() || page.content.title;
  const description = seo.description.trim() || page.content.summary;
  if (isDraftPreview) {
    return {
      title: { absolute: title },
      description,
      robots: {
        index: false,
        follow: false,
        googleBot: { index: false, follow: false },
      },
    };
  }

  const canonical = getCanonicalUrl(page.slug, seo.canonicalUrl);
  const openGraphTitle = seo.openGraphTitle.trim() || title;
  const openGraphDescription = seo.openGraphDescription.trim() || description;
  const image = seo.openGraphImage.trim() || hero.imageUrl;
  const absoluteImage = image.startsWith("/") ? new URL(image, SITE_URL).toString() : image;

  return {
    title: { absolute: title },
    description,
    keywords: seo.focusKeywords,
    alternates: { canonical },
    robots: {
      index: seo.robotsIndex,
      follow: seo.robotsFollow,
      googleBot: {
        index: seo.robotsIndex,
        follow: seo.robotsFollow,
        "max-video-preview": -1,
        "max-image-preview": "large",
        "max-snippet": -1,
      },
    },
    openGraph: {
      type: "website",
      title: openGraphTitle,
      description: openGraphDescription,
      url: canonical,
      siteName: "Hand Cleaned",
      locale: "en_AU",
      ...(absoluteImage ? { images: [{ url: absoluteImage, alt: openGraphTitle }] } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: openGraphTitle,
      description: openGraphDescription,
      ...(absoluteImage ? { images: [absoluteImage] } : {}),
    },
  };
}

export default async function LandingPageRoute({ params, searchParams }: Props) {
  const { slug } = await params;
  const { preview } = await searchParams;
  const isDraftPreview = preview === "draft";
  const page = isDraftPreview
    ? await getDraftPreview(slug)
    : await getPublishedLandingPage(slug);
  if (!page) {
    if (!isDraftPreview) {
      const targetSlug = await getPublishedLandingPageRedirect(slug);
      if (targetSlug && targetSlug !== slug) permanentRedirect(`/${targetSlug}`);
    }
    notFound();
  }

  const structuredData = page.content.seo.structuredData;
  const jsonLd = structuredData
    ? JSON.stringify(structuredData).replace(/</g, "\\u003c")
    : null;

  return (
    <>
      {jsonLd && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLd }}
        />
      )}
      <LandingPageRenderer content={page.content} />
    </>
  );
}
