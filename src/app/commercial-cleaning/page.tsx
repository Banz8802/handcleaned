import type { Metadata } from "next";
import { buildPageMetadata } from "@/lib/seo/seoConfig";
import CommercialHeroSection from "@/components/sections/CommercialHeroSection";
import CommercialPricingSection from "@/components/sections/CommercialPricingSection";
import LinenHireSection from "@/components/sections/LinenHireSection";
import ExtraServicesSection from "@/components/sections/ExtraServicesSection";
import CommercialServiceDetailsSection from "@/components/sections/CommercialServiceDetailsSection";
import TestimonialSection from "@/components/sections/TestimonialSection";
import ServicesSection from "@/components/sections/ServicesSection";
import CtaBannerSection from "@/components/sections/CtaBannerSection";
import LocationSection from "@/components/sections/LocationSection";

export const metadata: Metadata = buildPageMetadata('commercialCleaning');

import { getAdminSiteContent } from "@/services/adminContentService";

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export default async function CommercialCleaningPage() {
  const content = await getAdminSiteContent();

  return (
    <main className="flex flex-col min-h-screen">
      {/* Hero Section */}
      <CommercialHeroSection content={content.commercialPage.hero} />

      {/* Main Commercial Pricing Calculator ($68/hr excl. GST) */}
      <CommercialPricingSection />

      {/* Linen Hire Section (King, Single Kit Packs & Pool Towels) */}
      <LinenHireSection />

      {/* Extra Services Optional Add-ons (Price on Request / Manual Quote Required) */}
      <ExtraServicesSection />

      {/* Commercial Service Details & Business Benefits */}
      <CommercialServiceDetailsSection />

      {/* Reused Homepage Testimonial Section */}
      <TestimonialSection content={content.testimonials} />


      {/* Reused Homepage Services Section */}
      <div id="services">
        <ServicesSection />
      </div>

      {/* Reused Homepage CTA Banner Section */}
      <CtaBannerSection
        title="Ready for a Spotless Office or Commercial Property?"
        accentTitle="Book your commercial cleaning team in under 60 seconds."
      />

      {/* Reused Homepage Location Map Section */}
      <LocationSection />
    </main>
  );
}
