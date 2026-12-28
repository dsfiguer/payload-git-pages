/** A sidebar text in `language`: a plain string as is, else the language's entry, else English, else the first. */
export const navTextFor = (label: string | Record<string, string>, language: string): string => {
  if (typeof label === 'string') {
    return label
  }
  return label[language] ?? label.en ?? Object.values(label)[0] ?? ''
}
