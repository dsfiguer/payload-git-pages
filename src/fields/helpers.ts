import type { Condition, GroupField, JSONField, PayloadRequest, Validate } from 'payload'

import { componentPath } from '../shared/componentPaths.js'
import { IMAGE_FIELD_MARK } from '../shared/constants.js'
import { imageError } from '../shared/images.js'
import { isLinkUrl } from '../shared/links.js'
import { isEmptyValue } from '../shared/objects.js'

const BAD_LINK_MESSAGE = 'Enter a full URL or a path starting with /.'

const requiredMessage = (req?: PayloadRequest): string =>
  req?.t ? req.t('validation:required') : 'This field is required.'

/** The image field's `validate`; the plugin sets it at startup because it needs `media.publicPath`. */
export const validateImage =
  (mediaPrefix: string): Validate =>
  (value, options) => {
    if (options.required && isEmptyValue(value)) {
      return requiredMessage(options.req)
    }
    return imageError(value, mediaPrefix) ?? true
  }

/** An uploaded image, stored as an `ImageValue`; alt text and focal point are edited with it. */
export const imageField = (options: {
  admin?: { condition?: Condition; description?: string }
  label?: string
  localized?: boolean
  name: string
  required?: boolean
}): JSONField => ({
  ...options,
  type: 'json',
  admin: { ...options.admin, custom: { gitPages: IMAGE_FIELD_MARK } },
})

/** A link: `{ label, url }`, where `url` is a path, `#anchor`, http(s), mailto: or tel: URL. */
export const linkField = (options: {
  label?: string
  localized?: boolean
  name: string
  required?: boolean
}): GroupField => ({
  ...options,
  type: 'group',
  fields: [
    { name: 'label', type: 'text' },
    {
      name: 'url',
      type: 'text',
      admin: { components: { Field: componentPath('client', 'LinkUrlField') } },
      label: 'URL',
      required: options.required,
      // A custom validate replaces Payload's, so `required` is checked here too.
      validate: ((value, { req, required }) => {
        if (isEmptyValue(value)) {
          return required ? requiredMessage(req) : true
        }
        return isLinkUrl(value) ? true : BAD_LINK_MESSAGE
      }) as Validate,
    },
  ],
})
