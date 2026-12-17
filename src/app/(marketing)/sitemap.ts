import type { MetadataRoute } from 'next'
import { connection } from 'next/server'

import { env } from '@/env'
import { routes } from '@/lib/constants'
import { getSitemapEntries } from '@/server/content/queries'

/**
 * The sitemap.
 *
 * Static routes are listed explicitly; CMS pages and case studies come from the
 * database, so publishing a new page or study adds it here without a code
 * change. Pages marked `noIndex` are already excluded by the query. Every
 * entry carries `lastModified` from the row's `updatedAt` — the static routes
 * are CMS pages too, so their dates come from the same lookup by slug.
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Render per request. A prerendered sitemap freezes at deploy time, so
  // pages published in the admin afterward never reach Google. The query
  // below is tag-cached and publishing invalidates it, so this stays cheap.
  await connection()
  
  const base = env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, '')

  const staticRoutes: { path: string; slug: string; priority: number }[] = [
    { path: routes.home, slug: 'home', priority: 1 },
    { path: routes.services, slug: 'services', priority: 0.9 },
    { path: routes.caseStudies, slug: 'case-studies', priority: 0.9 },
    { path: routes.book, slug: 'book', priority: 0.9 },
    { path: routes.process, slug: 'process', priority: 0.7 },
    { path: routes.about, slug: 'about', priority: 0.7 },
    { path: routes.contact, slug: 'contact', priority: 0.8 },
  ]

  const { pages, caseStudies } = await getSitemapEntries()
  const pageDates = new Map(pages.map((page) => [page.slug, page.updatedAt]))

  // "home" has its own route; the rest of the CMS pages resolve via the
  // catch-all. Routes already listed above must not be duplicated.
  const listed = new Set(staticRoutes.map((route) => route.path))

  const cmsEntries = pages
    .filter((page) => page.slug !== 'home')
    .map((page) => ({ path: `/${page.slug}`, updatedAt: page.updatedAt }))
    .filter((entry) => !listed.has(entry.path))
    .map((entry) => ({
      url: `${base}${entry.path}`,
      lastModified: entry.updatedAt,
      priority: 0.5,
    }))

  return [
    ...staticRoutes.map((route) => {
      const lastModified = pageDates.get(route.slug)
      return {
        url: `${base}${route.path === '/' ? '' : route.path}`,
        ...(lastModified ? { lastModified } : {}),
        priority: route.priority,
      }
    }),
    ...caseStudies.map((study) => ({
      url: `${base}${routes.caseStudy(study.slug)}`,
      lastModified: study.updatedAt,
      priority: 0.8,
    })),
    ...cmsEntries,
  ]
}
