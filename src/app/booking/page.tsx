import { Suspense } from "react";
import type { Metadata } from "next";
import { getPublishedMetadata, getPublishedPageSeo } from "@/services/pageSeoService";
import { ManagedHeadingProvider } from "@/components/seo/ManagedHeadingProvider";
import BookingHero from "@/components/booking/BookingHero";
import BookingFlow from "@/components/booking/BookingFlow";
import TestimonialSection from "@/components/sections/TestimonialSection";

export async function generateMetadata(): Promise<Metadata> {
  return getPublishedMetadata("booking");
}

export default async function BookingPage() {
  const seo = await getPublishedPageSeo("booking");

  return (
    <ManagedHeadingProvider
      values={seo ? { ...seo.h2_headings, "hero-heading": seo.h1_heading } : {}}
    >
      <main className="flex flex-col min-h-screen">
      {/* Booking Hero Banner */}
      <BookingHero />

      {/* Main Multi-Step Booking Flow wrapped in Suspense */}
      <Suspense fallback={<div className="py-20 text-center text-[#1A2E44] font-bold text-[#2CBAE8]">Loading booking system...</div>}>
        <BookingFlow />
      </Suspense>

      {/* Reused Testimonials Section */}
        <TestimonialSection />
      </main>
    </ManagedHeadingProvider>
  );
}
