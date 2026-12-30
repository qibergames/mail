// Hues that stay legible under white lettering; yellows and olives turn muddy at that lightness.
const HUES = [8, 28, 48, 145, 165, 190, 215, 240, 262, 285, 310, 340]

/** A stable colour per sender, so the same person is recognisable down the list. */
export function avatarHue(address: string) {
  let hash = 0
  for (const char of address.trim().toLowerCase()) hash = (hash * 31 + char.codePointAt(0)!) >>> 0
  return HUES[hash % HUES.length]
}

/** Splits "Name <address>" into its parts; a bare address stands in for the missing name. */
export function senderParts(value: string) {
  const address = value.match(/<([^>]+)>/)?.[1]
  if (!address) return { name: value, address: value }
  const name = value.slice(0, value.indexOf('<')).trim().replace(/^"([\s\S]*)"$/, '$1').replaceAll('\\"', '"').replaceAll('\\\\', '\\')
  return { name: name || address, address }
}
