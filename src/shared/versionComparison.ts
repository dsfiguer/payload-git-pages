/** What a version is compared against by default: the version before it, else the live document. */
export const defaultComparison = <Current extends string>(
  versions: readonly { id: string }[],
  id: string,
  current: Current,
): Current | string => {
  const index = versions.findIndex((version) => version.id === id)
  return index === -1 ? current : (versions[index + 1]?.id ?? current)
}
