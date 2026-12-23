/** What `payload generate:types` writes for the section in content.ts. */
export interface HeroSection {
  heading: string
  image?: { [k: string]: unknown } | unknown[] | string | number | boolean | null
  link?: { label?: string | null; url?: string | null }
}
