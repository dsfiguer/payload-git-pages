import { NavGroup } from '@payloadcms/ui'
import type { NavPreferences, ServerProps } from 'payload'
import React from 'react'

import { NavLinks } from './NavLinks.js'
import { navTextFor } from './navText.js'

const isNavPreferences = (value: unknown): value is Partial<NavPreferences> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isGroupOpen = async (
  { payload, user }: { user: NonNullable<ServerProps['user']> } & Pick<ServerProps, 'payload'>,
  group: string,
): Promise<boolean | undefined> => {
  const { docs } = await payload.find({
    collection: 'payload-preferences',
    depth: 0,
    limit: 1,
    pagination: false,
    where: {
      and: [
        { key: { equals: 'nav' } },
        { 'user.relationTo': { equals: user.collection } },
        { 'user.value': { equals: user.id } },
      ],
    },
  })
  const preferences: unknown = docs[0]?.value
  return isNavPreferences(preferences) ? preferences.groups?.[group]?.open : undefined
}

/**
 * The page list in a nav group of its own, because Payload's groups cannot hold a link to a custom
 * view. Props come from the `beforeNavLinks` clientProps set in src/index.ts. Registered when the
 * plugin is disabled too; it then shows nothing.
 */
export async function NavigationGroup({
  disabled,
  group,
  i18n,
  label,
  payload,
  user,
}: {
  disabled: boolean
  group: string | Record<string, string>
  label: string | Record<string, string>
} & ServerProps): Promise<null | React.JSX.Element> {
  if (disabled || !user) {
    return null
  }
  const groupText = navTextFor(group, i18n.language)
  return (
    <NavGroup isOpen={await isGroupOpen({ payload, user }, groupText)} label={groupText}>
      <NavLinks label={label} />
    </NavGroup>
  )
}
