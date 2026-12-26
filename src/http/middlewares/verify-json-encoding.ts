import { isUtf8 } from 'node:buffer';

function verifyUtf7(body: Buffer, imap: boolean): void {
  const ascii = body.toString('latin1');
  const invalidDirectByte = imap ? /[^\x20-\x7e]/ : /[^\x09\x0a\x0d\x20-\x7e]|[\\~]/;
  if (invalidDirectByte.test(ascii)) {
    throw new Error('Invalid UTF-7 byte');
  }

  const shifts = imap ? /&([A-Za-z0-9+,]*)(-?)/g : /\+([A-Za-z0-9+/]*)(-?)/g;
  const decoder = new TextDecoder('utf-16be', { fatal: true });
  for (const [, encoded, terminator] of ascii.matchAll(shifts)) {
    if (!encoded && terminator) continue; // An escaped shift character.
    if (!encoded || (imap && !terminator)) throw new Error('Invalid UTF-7 shift');

    const base64 = encoded.replaceAll(',', '/');
    const bytes = Buffer.from(base64, 'base64');
    if (bytes.toString('base64').replace(/=+$/, '') !== base64) {
      throw new Error('Invalid UTF-7 shift');
    }
    const decoded = decoder.decode(bytes);
    if (imap && /[\x20-\x7e]/.test(decoded)) {
      throw new Error('Invalid printable character in UTF-7 IMAP shift');
    }
  }
}

export function verifyJsonEncoding(body: Buffer, encoding: string): void {
  // Use the same spelling normalization as the Express parser's charset codec.
  // The parser checks that the declared charset is supported before calling verify.
  const charset = encoding.replace(/:\d{4}$/, '').replace(/[^a-z0-9]/g, '');
  if (charset === 'utf8') {
    if (!isUtf8(body)) throw new Error('Invalid UTF-8 byte sequence');
    return;
  }

  if (/^utf16(?:le|be)?$/.test(charset)) {
    // In auto mode JSON starts with a BOM, ASCII whitespace or an ASCII delimiter.
    const hasBigEndianBom = body[0] === 0xfe && body[1] === 0xff;
    const bigEndian = charset === 'utf16be' ||
      (charset === 'utf16' && (body[0] === 0 || hasBigEndianBom));
    new TextDecoder(bigEndian ? 'utf-16be' : 'utf-16le', { fatal: true }).decode(body);
    return;
  }

  if (/^utf32(?:le|be)?$/.test(charset)) {
    if (body.length % 4 !== 0) throw new Error('Incomplete UTF-32 code point');
    const bigEndian = charset === 'utf32be' || (charset === 'utf32' && body[0] === 0);
    for (let offset = 0; offset < body.length; offset += 4) {
      const value = bigEndian ? body.readUInt32BE(offset) : body.readUInt32LE(offset);
      if (value > 0x10ffff || (value >= 0xd800 && value <= 0xdfff)) {
        throw new Error('Invalid UTF-32 code point');
      }
    }
    return;
  }

  if (charset === 'utf7' || charset === 'utf7imap') verifyUtf7(body, charset === 'utf7imap');
}
