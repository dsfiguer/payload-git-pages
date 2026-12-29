export const defaults: {
  apiUrl: string
  branch: string
  contentDir: string
  globalsDir: string
  group: string
  label: string
  mediaDir: string
  mediaMaxBytes: number
  mediaMaxWidth: number
  mediaPublicPath: string
  skipCi: boolean
} = {
  apiUrl: 'https://api.github.com',
  branch: 'main',
  contentDir: 'content/pages',
  globalsDir: 'content/globals',
  group: 'Website',
  label: 'Pages',
  mediaDir: 'public/content-media',
  mediaMaxBytes: 10 * 1024 * 1024,
  mediaMaxWidth: 2400,
  mediaPublicPath: '/content-media',
  skipCi: true,
}
