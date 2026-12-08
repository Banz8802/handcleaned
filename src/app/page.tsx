import type { Metadata } from "next";
import { getPublishedMetadata, getPublishedPageSeo } from "@/services/pageSeoService";
import { ManagedHeadingProvider } from "@/components/seo/ManagedHeadingProvider";
import HeroSection from "@/components/sections/HeroSection";
import AboutSection from "@/components/sections/AboutSection";
import ServicesSection from "@/components/sections/ServicesSection";
import BookingSection from "@/components/sections/BookingSection";
import SpecializedServicesSection from "@/components/sections/SpecializedServicesSection";
import TestimonialSection from "@/components/sections/TestimonialSection";
import CtaBannerSection from "@/components/sections/CtaBannerSection";
import LocationSection from "@/components/sections/LocationSection";
import { getAdminSiteContent } from "@/services/adminContentService";
import { getPublishedVideoPlacement } from "@/services/videoLifecycleService";

export async function generateMetadata(): Promise<Metadata> {
  return getPublishedMetadata("home");
}

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function Home() {
  const [content, seo, videoSources] = await Promise.all([
    getAdminSiteContent(),
    getPublishedPageSeo("home"),
    getPublishedVideoPlacement("homepage.hero"),
  ]);

  return (
    <ManagedHeadingProvider
      values={seo ? { ...seo.h2_headings, "hero-heading": seo.h1_heading } : {}}
    >
      <main className="flex flex-col">
        <HeroSection content={content.hero} videoSources={videoSources} />
        <AboutSection content={content.homeAbout} />
        <ServicesSection />
        <BookingSection />
        <SpecializedServicesSection />
        <TestimonialSection content={content.testimonials} />
        <CtaBannerSection />
        <LocationSection />
      </main>
    </ManagedHeadingProvider>
  );
}