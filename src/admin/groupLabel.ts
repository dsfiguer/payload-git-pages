/** The sidebar group label in `language`: a plain string as is, else the language's entry, else English, else the first. */
export const groupLabelFor = (label: string | Record<string, string>, language: string): string => {
  if (typeof label === 'string') {
    return label
  }
  return label[language] ?? label.en ?? Object.values(label)[0] ?? ''
}
