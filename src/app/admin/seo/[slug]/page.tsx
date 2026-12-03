import { notFound } from "next/navigation";
import { PageSeoEditor } from "@/components/admin/PageSeoEditor";
import { requireAdminSession } from "@/services/adminAuthService";
import { getSeoDefaults, getSeoPage } from "@/lib/seo/pageSeo";
import { getAdminSiteContent, getAvailableMediaAssets } from "@/services/adminContentService";
import { getAdminPageSeoRecords } from "@/services/pageSeoService";

export const dynamic = "force-dynamic";

export default async function AdminSeoEditorPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await requireAdminSession();
  const { slug } = await params;
  const definition = getSeoPage(slug);
  if (!definition) notFound();

  const [result, siteContent] = await Promise.all([
    getAdminPageSeoRecords(),
    getAdminSiteContent(),
  ]);
  const record = result.data?.find((item) => item.page_slug === slug) || null;
  const defaults = getSeoDefaults(definition);
  const contentDefaults = {
    home: {
      h1_heading: siteContent.hero.heading,
      h2_headings: {
        "about-heading": siteContent.homeAbout.heading,
        "testimonial-heading": siteContent.testimonials.sectionHeading,
      },
    },
    residentialCleaning: {
      h1_heading: siteContent.residentialPage.hero.heading,
      h2_headings: {
        "residential-details-heading": siteContent.residentialPage.featuresTitle,
        "testimonial-heading": siteContent.testimonials.sectionHeading,
      },
    },
    airbnbCleaning: {
      h1_heading: siteContent.airbnbPage.hero.heading,
      h2_headings: {
        "service-details-heading": siteContent.airbnbPage.featuresTitle,
        "testimonial-heading": siteContent.testimonials.sectionHeading,
      },
    },
    commercialCleaning: {
      h1_heading: siteContent.commercialPage.hero.heading,
      h2_headings: {
        "commercial-details-heading": siteContent.commercialPage.featuresTitle,
        "testimonial-heading": siteContent.testimonials.sectionHeading,
      },
    },
    aboutUs: {
      h1_heading: siteContent.aboutPage.hero.heading,
      h2_headings: {
        "about-intro-heading": siteContent.aboutPage.intro.heading,
      },
    },
    linenHire: {
      h2_headings: {
        "commercial-details-heading": siteContent.commercialPage.featuresTitle,
        "testimonial-heading": siteContent.testimonials.sectionHeading,
      },
    },
  }[definition.slug] || {};
  const initialData = record || {
    ...defaults,
    ...contentDefaults,
    h2_headings: { ...defaults.h2_headings, ...contentDefaults.h2_headings },
  };

  return (
    <PageSeoEditor
      definition={definition}
      initialData={initialData}
      initialUpdatedAt={record?.updated_at || null}
      isPublished={record?.is_published || false}
      mediaImages={getAvailableMediaAssets().images}
      databaseError={result.error}
    />
  );
}
