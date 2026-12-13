const BASE64URL_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

export const base64UrlEncode = (bytes: Uint8Array): string => {
  let output = ''
  for (let index = 0; index < bytes.length; index += 3) {
    const first = bytes[index] ?? 0
    const second = bytes[index + 1]
    const third = bytes[index + 2]

    output += BASE64URL_ALPHABET[first >> 2]
    output += BASE64URL_ALPHABET[((first & 0b11) << 4) | ((second ?? 0) >> 4)]
    if (second === undefined) break
    output += BASE64URL_ALPHABET[((second & 0b1111) << 2) | ((third ?? 0) >> 6)]
    if (third === undefined) break
    output += BASE64URL_ALPHABET[third & 0b111111]
  }
  return output
}

export const base64UrlDecode = (value: string): Uint8Array => {
  const bytes: number[] = []
  let buffer = 0
  let bits = 0

  for (const character of value) {
    const index = BASE64URL_ALPHABET.indexOf(character)
    if (index === -1) continue
    buffer = (buffer << 6) | index
    bits += 6
    if (bits >= 8) {
      bits -= 8
      bytes.push((buffer >> bits) & 0xff)
    }
  }

  return new Uint8Array(bytes)
}

export const randomToken = (byteLength = 32): string => {
  const bytes = new Uint8Array(byteLength)
  crypto.getRandomValues(bytes)
  return base64UrlEncode(bytes)
}

export const sha256Hex = async (value: string): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

export const newId = (): string => crypto.randomUUID()

export const constantTimeEqual = (left: string, right: string): boolean => {
  if (left.length !== right.length) return false
  let difference = 0
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index)
  }
  return difference === 0
}
