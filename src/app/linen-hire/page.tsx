import type { Metadata } from "next";
import { getPublishedMetadata, getPublishedPageSeo } from "@/services/pageSeoService";
import { ManagedHeadingProvider } from "@/components/seo/ManagedHeadingProvider";
import LinenHireSection from "@/components/sections/LinenHireSection";
import CommercialServiceDetailsSection from "@/components/sections/CommercialServiceDetailsSection";
import TestimonialSection from "@/components/sections/TestimonialSection";
import ServicesSection from "@/components/sections/ServicesSection";
import CtaBannerSection from "@/components/sections/CtaBannerSection";
import LocationSection from "@/components/sections/LocationSection";

export async function generateMetadata(): Promise<Metadata> {
  return getPublishedMetadata("linenHire");
}

export default async function LinenHirePage() {
  const seo = await getPublishedPageSeo("linenHire");

  return (
    <ManagedHeadingProvider
      values={seo ? { ...seo.h2_headings, "hero-heading": seo.h1_heading } : {}}
    >
      <main className="flex flex-col min-h-screen">
      {/* Linen Hire Main Section */}
      <LinenHireSection />

      {/* Commercial Service Details */}
      <CommercialServiceDetailsSection />

      {/* Reused Homepage Testimonial Section */}
      <TestimonialSection />

      {/* Reused Homepage Services Section */}
      <div id="services">
        <ServicesSection />
      </div>

      {/* Reused Homepage CTA Banner Section */}
      <CtaBannerSection
        title="Ready for Hotel-Quality Linen Supply?"
        accentTitle="Order your linen hire packages in under 60 seconds."
      />

      {/* Reused Homepage Location Map Section */}
        <LocationSection />
      </main>
    </ManagedHeadingProvider>
  );
}
