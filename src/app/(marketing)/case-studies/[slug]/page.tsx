import type { Metadata } from 'next'
import { draftMode } from 'next/headers'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft, ArrowRight } from 'lucide-react'
import {
  getCaseStudyDetail,
  getCaseStudyList,
  getCaseStudySlugs,
} from '@/server/content/site-content'
import { cn } from '@/lib/utils'
import { MediaImage } from '@/components/media/media-image'
import { Container, Eyebrow, CountUp } from '@/components/site/ui'
import { Reveal, RevealLines } from '@/components/site/reveal'
import { FinalCta } from '@/features/marketing/sections'
import { getMarketingPage } from '@/server/content/marketing-content'

/**
 * Prerenders every published case study at build time (ADR-017). Reads the
 * same source as the page, so a newly published study is picked up on the
 * next build and served on demand before that.
 */
export async function generateStaticParams() {
  const slugs = await getCaseStudySlugs()
  // Cache Components requires at least one result. The bundled fallback means
  // this is never empty today, but relying on that is a trap for whoever
  // removes it later.
  return (slugs.length > 0 ? slugs : ['__no-published-content__']).map((slug) => ({
    slug,
  }))
}

/** Published normally; the unpublished draft under Draft Mode (CMS.md §5). */
async function loadStudy(slug: string) {
  const { isEnabled } = await draftMode()
  return getCaseStudyDetail(slug, { draft: isEnabled })
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>
}): Promise<Metadata> {
  const { slug } = await params
  const study = await loadStudy(slug)

  // `notFound()` here rather than only in the page body. Metadata is resolved
  // before the response starts streaming, so this is what makes a missing case
  // study return a real 404 on the *first* request — the one a crawler makes.
  // Left to the body alone, the shell has already flushed a 200 and the result
  // is a soft 404 until the response happens to be cached.
  if (!study) notFound()

  return {
    title: `${study.brand} Case Study`,
    description: study.summary,
    alternates: { canonical: `/case-studies/${slug}` },
  }
}

/**
 * Blocking rather than instant-shell (ADR-017 revisited).
 *
 * Every published slug is prerendered by `generateStaticParams`, so real pages
 * are served as static HTML and lose nothing here. The only URLs that reach a
 * runtime render are ones that do not exist — and with an instant shell those
 * flush a 200 before `notFound()` is ever reached, producing a soft 404 that
 * search engines treat as a thin page. Blocking lets the 404 status be set
 * correctly, which matters more than an instant shell on a URL with no content.
 */
export const instant = false

export default async function CaseStudyPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const [study, caseStudies, indexPage] = await Promise.all([
    loadStudy(slug),
    getCaseStudyList(),
    getMarketingPage('case-studies'),
  ])

  if (!study) notFound()

  // The site-wide closing band, taken from the case study index page so the two
  // never drift. Falls back to nothing rather than to hard-coded copy.
  const sharedCtaSection = indexPage.sections.find(
    (section) => section.type === 'FINAL_CTA' && section.isEnabled,
  )
  const sharedCtaData = (sharedCtaSection?.data ?? {}) as {
    heading?: string
    body?: string
    primaryCta?: { label: string; href: string }
    secondaryCta?: { label: string; href: string }
  }
  const sharedCta = {
    heading: sharedCtaData.heading ?? '',
    body: sharedCtaData.body ?? '',
    primaryCta: sharedCtaData.primaryCta,
    secondaryCta: sharedCtaData.secondaryCta,
  }

  // Wraps around to the first study after the last one. `study` exists, so the
  // list is non-empty and the modulo always lands on a real entry — the
  // fallback exists to satisfy the compiler, not a real case.
  const index = caseStudies.findIndex((s) => s.slug === slug)
  const next = caseStudies[(index + 1) % caseStudies.length] ?? study

  /**
   * Empty fields drop out rather than rendering a labelled blank.
   *
   * Not every engagement has a verified answer for every heading, and an SMS
   * block on an email-only engagement would claim a channel Kova did not run.
   * Fewer blocks is the correct outcome; filling them is not. The headings
   * themselves come from the CMS and fall back to the designed defaults.
   */
  const blocks = [
    { label: study.labels.background, body: study.background },
    { label: study.labels.challenge, body: study.challenge },
    { label: study.labels.design, body: study.design },
    { label: study.labels.automation, body: study.automation },
    { label: study.labels.sms, body: study.sms },
    ...study.blocks,
  ].filter((block) => block.body.trim().length > 0)

  /**
   * The closing band.
   *
   * A study overrides it only when the ask genuinely differs; otherwise the
   * site-wide copy from Admin → Pages → Case studies is used, so a change there
   * reaches every study without editing each one.
   */
  const closing = study.cta.heading.trim()
    ? {
        heading: study.cta.heading,
        body: study.cta.body,
        primaryCta: { label: study.cta.primaryLabel, href: study.cta.primaryHref },
        secondaryCta: {
          label: study.cta.secondaryLabel,
          href: study.cta.secondaryHref,
        },
      }
    : sharedCta

  return (
    <>
      <section className="border-b border-border pt-32 sm:pt-40">
        <Container>
          <Link
            href="/case-studies"
            className="inline-flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" />
            All case studies
          </Link>

          <div className="mt-8 flex items-center gap-3.5 text-[0.8125rem] font-medium tracking-[0.08em] text-foreground/65 uppercase">
            <span className="h-px w-7 shrink-0 bg-brand" aria-hidden />
            {study.category}
          </div>

          <h1 className="mt-6 max-w-4xl text-5xl leading-[0.95] font-medium tracking-tight sm:text-6xl md:text-7xl">
            <RevealLines lines={[study.brand]} />
          </h1>
          <Reveal delay={0.15}>
            <p className="mt-6 max-w-2xl text-lg leading-relaxed text-pretty text-muted-foreground">
              {study.summary}
            </p>
          </Reveal>

          {study.results.length > 0 && (
            <div
              className={cn(
                'mt-14 grid gap-x-12 gap-y-10',
                // Sized to what exists. A two-metric study in a three-column
                // grid reads as a missing third, which invites filling it.
                study.results.length >= 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2',
              )}
            >
              {study.results.map((result) => (
                <div key={result.label} className="border-t-2 border-brand pt-6">
                  <div className="text-4xl font-semibold tracking-tight text-foreground tabular-nums sm:text-5xl">
                    <CountUp value={result.value} />
                  </div>
                  <div className="mt-3 text-[0.9375rem] leading-relaxed text-muted-foreground">
                    {result.label}
                  </div>
                </div>
              ))}
            </div>
          )}
          {study.results.length > 0 && study.resultsPeriod && (
            <p className="mt-4 text-sm text-muted-foreground">{study.resultsPeriod}</p>
          )}

          {/* Only when a hero image has actually been chosen in the admin. No
              study has one today, so nothing about the page changes until one
              is uploaded — and there is no placeholder frame in the meantime. */}
          {study.heroImage && (
            <Reveal className="mt-14">
              <MediaImage
                asset={study.heroImage}
                sizes="(max-width: 768px) 100vw, 768px"
                priority
                className="mx-auto max-h-[480px] max-w-[640px] w-auto"
              />
            </Reveal>
          )}
          <div className="pb-16" />
        </Container>
      </section>

      <section className="py-20 sm:py-28">
        <Container>
          <div className="flex flex-col gap-14">
            {blocks.map((block) => (
              <Reveal key={block.label}>
                <div className="grid gap-4 sm:grid-cols-[8rem_1fr] sm:gap-8">
                  <Eyebrow>{block.label}</Eyebrow>
                  <p className="max-w-2xl text-lg leading-relaxed text-pretty text-foreground/85">
                    {block.body}
                  </p>
                </div>
              </Reveal>
            ))}

            {study.strategy.length > 0 && (
              <Reveal>
                <div className="grid gap-4 sm:grid-cols-[8rem_1fr] sm:gap-8">
                  <Eyebrow>{study.labels.strategy}</Eyebrow>
                  <ul className="flex flex-col gap-3">
                    {study.strategy.map((item) => (
                      <li
                        key={item}
                        className="flex items-start gap-3 text-lg leading-relaxed text-foreground/85"
                      >
                        <span
                          className="mt-3.5 h-px w-4 shrink-0 bg-brand"
                          aria-hidden
                        />
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              </Reveal>
            )}
          </div>
        </Container>
      </section>

      <section className="border-t border-border py-16">
        <Container>
          <Link
            href={`/case-studies/${next.slug}`}
            className="group flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
          >
            <div>
              <span className="text-[0.8125rem] font-medium tracking-[0.08em] text-foreground/65 uppercase">
                {study.labels.next}
              </span>
              <div className="mt-2 text-3xl font-medium tracking-tight sm:text-4xl">
                {next.brand}
              </div>
            </div>
            <ArrowRight className="h-7 w-7 text-muted-foreground transition-transform duration-300 group-hover:translate-x-2 group-hover:text-primary" />
          </Link>
        </Container>
      </section>

      <FinalCta {...closing} />
    </>
  )
}
