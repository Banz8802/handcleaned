import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import type { LandingPageContent, LandingPageSection } from "@/lib/landing-pages/landingPages";

function isSafeLink(value: string): boolean {
  if (value.startsWith("/") && !value.startsWith("//") && !value.includes("\\")) return true;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

function ContentLink({
  href,
  children,
  className,
}: {
  href: string;
  children: ReactNode;
  className: string;
}) {
  if (!isSafeLink(href)) return null;
  if (href.startsWith("/")) return <Link href={href} className={className}>{children}</Link>;
  return <a href={href} className={className} rel="noreferrer">{children}</a>;
}

function ContentImage({ src, alt }: { src: string; alt: string }) {
  if (!src || !isSafeLink(src)) return null;
  return (
    <Image
      src={src}
      alt={alt}
      width={960}
      height={640}
      unoptimized
      className="h-full w-full rounded-3xl object-cover"
    />
  );
}

function SectionContent({ section }: { section: LandingPageSection }) {
  switch (section.type) {
    case "rich_text":
      return (
        <p className={`whitespace-pre-line leading-8 text-slate-600 ${section.id === "booking-process" ? "text-left" : ""}`}>
          {section.body}
        </p>
      );
    case "services":
      return (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {section.items.map((service, index) => (
            <article key={`${service.title}-${index}`} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
              {service.imageUrl && (
                <div className="aspect-[3/2]">
                  <ContentImage src={service.imageUrl} alt={service.imageAlt} />
                </div>
              )}
              <div className="p-5">
                <h3 className="text-lg font-bold text-[#1A2E44]">{service.title}</h3>
                <p className="mt-2 whitespace-pre-line leading-7 text-slate-600">{service.description}</p>
                {service.href && (
                  <ContentLink href={service.href} className="mt-4 inline-flex font-bold text-[#17739C] hover:underline">
                    Learn more <span aria-hidden="true">→</span>
                  </ContentLink>
                )}
              </div>
            </article>
          ))}
        </div>
      );
    case "pricing":
      return (
        <>
          {section.introduction && <p className="mb-6 whitespace-pre-line leading-7 text-slate-600">{section.introduction}</p>}
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {section.items.map((option, index) => (
              <article key={`${option.name}-${index}`} className="rounded-2xl border border-slate-200 bg-white p-6">
                <h3 className="text-lg font-bold text-[#1A2E44]">{option.name}</h3>
                {option.price && <p className="mt-3 text-2xl font-extrabold text-[#17739C]">{option.price}</p>}
                <p className="mt-3 whitespace-pre-line leading-7 text-slate-600">{option.details}</p>
              </article>
            ))}
          </div>
        </>
      );
    case "testimonials":
      return (
        <div className="grid gap-5 md:grid-cols-2">
          {section.items.map((testimonial, index) => (
            <figure key={`${testimonial.name}-${index}`} className="rounded-2xl border border-slate-200 bg-white p-6">
              <blockquote className="whitespace-pre-line leading-7 text-slate-700">“{testimonial.quote}”</blockquote>
              <figcaption className="mt-4 font-bold text-[#1A2E44]">
                {testimonial.name}
                {testimonial.role && <span className="ml-2 font-normal text-slate-500">· {testimonial.role}</span>}
              </figcaption>
            </figure>
          ))}
        </div>
      );
    case "faq":
      return (
        <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white px-5 text-left">
          {section.items.map((faq, index) => (
            <details key={`${faq.question}-${index}`} className="py-4">
              <summary className="cursor-pointer font-bold text-[#1A2E44]">{faq.question}</summary>
              <p className="mt-3 whitespace-pre-line leading-7 text-slate-600">{faq.answer}</p>
            </details>
          ))}
        </div>
      );
    case "locations":
      return (
        <>
          {section.introduction && <p className="mb-5 whitespace-pre-line leading-7 text-slate-600">{section.introduction}</p>}
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {section.locations.map((location, index) => (
              <li key={`${location}-${index}`} className="rounded-xl border border-slate-200 bg-white px-4 py-3 font-semibold text-slate-700">
                {location}
              </li>
            ))}
          </ul>
        </>
      );
    case "cta":
      return (
        <div className="rounded-3xl bg-[#1A2E44] px-6 py-10 text-center text-white sm:px-10">
          <p className="mx-auto max-w-3xl whitespace-pre-line leading-7 text-white/85">{section.body}</p>
          {section.buttonText && section.buttonUrl && (
            <ContentLink
              href={section.buttonUrl}
              className="mt-6 inline-flex rounded-full bg-[#2CBAE8] px-7 py-3 font-bold text-white transition hover:bg-[#17739C]"
            >
              {section.buttonText}
            </ContentLink>
          )}
        </div>
      );
  }
}

export function LandingPageRenderer({ content }: { content: LandingPageContent }) {
  const { hero } = content;
  return (
    <main>
      <section className="bg-[#00AEEF] py-14 sm:py-20 lg:py-28">
        <div className="mx-auto grid max-w-[1200px] items-center gap-10 px-6 lg:grid-cols-2 lg:px-8">
          <div className="text-center lg:text-left">
            {hero.eyebrow && (
              <p className="mb-4 text-sm font-bold uppercase tracking-[0.16em] text-[#1A2E44]">{hero.eyebrow}</p>
            )}
            <h1 className="text-4xl font-extrabold leading-tight tracking-tight text-[#1A2E44] sm:text-5xl">
              {hero.heading}
            </h1>
            {hero.description && (
              <p className="mt-5 whitespace-pre-line text-lg leading-8 text-[#1A2E44]">{hero.description}</p>
            )}
            {hero.ctaText && hero.ctaUrl && (
              <ContentLink
                href={hero.ctaUrl}
                className="mt-7 inline-flex rounded-full bg-[#1A2E44] px-7 py-3.5 font-bold text-white transition hover:bg-[#17739C]"
              >
                {hero.ctaText}
              </ContentLink>
            )}
          </div>
          {hero.imageUrl && (
            <div className="aspect-[4/3] overflow-hidden rounded-3xl bg-slate-100 shadow-lg">
              <ContentImage src={hero.imageUrl} alt={hero.imageAlt} />
            </div>
          )}
        </div>
      </section>

      {content.sections.map((section, index) => {
        const darkBackground = section.type === "services" && section.background === "dark-blue";
        return (
          <section
            key={section.id}
            className={`py-14 sm:py-20 ${darkBackground ? "bg-[#1A2E44]" : index % 2 === 0 ? "bg-white" : "bg-[#F7FBFF]"}`}
          >
            <div className="mx-auto max-w-[1200px] px-6 text-center lg:px-8">
              {section.heading && (
                <h2 className={`mb-8 text-3xl font-extrabold tracking-tight sm:text-4xl ${darkBackground ? "text-white" : "text-[#1A2E44]"}`}>
                  {section.heading}
                </h2>
              )}
              <SectionContent section={section} />
            </div>
          </section>
        );
      })}
    </main>
  );
}
