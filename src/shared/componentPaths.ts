import { PACKAGE_NAME } from './constants.js'

/** An import-map path to a component the package exports from `/client` or `/rsc`. */
export const componentPath = (entry: 'client' | 'rsc', exportName: string): string =>
  `${PACKAGE_NAME}/${entry}#${exportName}`
