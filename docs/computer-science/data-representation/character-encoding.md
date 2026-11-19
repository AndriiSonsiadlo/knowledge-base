---
id: character-encoding
title: Character Encoding
sidebar_label: Character Encoding
sidebar_position: 5
tags: [computer-science, data-representation, unicode, utf-8, ascii]
---

export const hex = (n, w) => n.toString(16).toUpperCase().padStart(w, "0");

export const utf8 = (cp) => {
  if (cp < 0x80) return [cp];
  if (cp < 0x800) return [0xc0 | (cp >> 6), 0x80 | (cp & 63)];
  if (cp < 0x10000) return [0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63)];
  return [0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63)];
};

export const LEAD = { 1: [1, 7], 2: [3, 5], 3: [4, 4], 4: [5, 3] };

# Character Encoding

**Prerequisites:** [Binary, Hex, and Bitwise Building Blocks](./basics.md) — bytes, hex and masks.

A file on disk is a sequence of bytes; the letter `é` is not a byte. Turning text into bytes and
back takes two separate agreements. **Unicode** assigns every character a number, its **code
point**, written `U+00E9`. An **encoding** such as UTF-8 says how to write that number as bytes.
When the writer and the reader disagree about the encoding, the reader gets valid-looking but wrong
text, called **mojibake**: `café` saved as UTF-8 and opened as Latin-1 shows `cafÃ©`. This page
explains both agreements, how UTF-8 packs a code point into one to four bytes, and the length and
validation bugs that follow from it.

## From ASCII to Unicode

**ASCII** (1963, revised 1967) used 7 bits for 128 characters: 33 control codes (0x00 to 0x1F and
0x7F), the space, digits, Latin letters and punctuation.

<Figure src="/img/cs/bit-manipulation/ascii-table.png"
        alt="The 7-bit ASCII table, listing control characters in the first two columns and printable characters — digits, uppercase letters, lowercase letters and punctuation — in the remaining columns"
        caption="7-bit ASCII. Digits start at 0x30, uppercase at 0x41, lowercase at 0x61: upper and lower case differ only in bit 5 (0x20)." />

Bytes have 8 bits, so 128 values were left over, and dozens of incompatible code pages and multi-byte
encodings (Latin-1, Windows-1251, Shift JIS and others) gave them different meanings. The same byte 0xE9 was
`é` in Latin-1 and `й` in Windows-1251. Unicode replaced them with one code space, U+0000 to
U+10FFFF (1,114,112 code points), shared by every script. Its first 256 code points are Latin-1,
and its first 128 are ASCII.

## Code points versus bytes

<Diagram title="Three layers of a piece of text" caption="The same string, three counts. Which one a function returns depends on the language." accent="violet">
  <DiagramNode icon="type" title="What the user sees">One visible character (a grapheme cluster), e.g. é</DiagramNode>
  <DiagramArrow label="Unicode: one or more code points" />
  <DiagramNode icon="binary" title="Code points" accent>U+00E9, or U+0065 U+0301 (e + combining acute accent)</DiagramNode>
  <DiagramArrow label="encoding: UTF-8, UTF-16, UTF-32" />
  <DiagramNode icon="hard-drive" title="Bytes">C3 A9 in UTF-8; E9 00 in UTF-16LE</DiagramNode>
</Diagram>

A code point is a number; it has no size until an encoding gives it one. The three Unicode
encodings differ in their **code unit**, the fixed-size piece they work in:

| Encoding | Code unit | Units per code point | ASCII-compatible | Main use |
|---|---|---|---|---|
| UTF-8 | 1 byte | 1 to 4 | Yes: ASCII text is valid UTF-8, byte for byte | Files, the web, Linux and macOS APIs |
| UTF-16 | 2 bytes | 1 or 2 (a **surrogate pair** above U+FFFF) | No | Windows APIs, Java and JavaScript strings |
| UTF-32 | 4 bytes | 1 | No | In-memory processing where fixed width matters |

## How UTF-8 packs a code point

UTF-8 (RFC 3629) chooses the length from the size of the code point, then spreads the code point's
bits across a fixed template. The first byte's high bits say how many bytes follow; every
following byte starts with `10`.

| Code point range | Bytes | Template | Payload bits |
|---|---|---|---|
| U+0000 – U+007F | 1 | `0xxxxxxx` | 7 |
| U+0080 – U+07FF | 2 | `110xxxxx 10xxxxxx` | 11 |
| U+0800 – U+FFFF | 3 | `1110xxxx 10xxxxxx 10xxxxxx` | 16 |
| U+10000 – U+10FFFF | 4 | `11110xxx 10xxxxxx 10xxxxxx 10xxxxxx` | 21 |

### Worked example: encoding `€` (U+20AC)

<Walkthrough title="U+20AC to UTF-8" accent="violet">
  <Step title="Pick the length">

0x20AC lies in U+0800 – U+FFFF, so it takes <StepChange>3 bytes</StepChange> with template
`1110xxxx 10xxxxxx 10xxxxxx`.

  </Step>
  <Step title="Write the code point in 16 bits">

0x20AC = <StepChange>`0010 0000 1010 1100`</StepChange>.

  </Step>
  <Step title="Split into 4 + 6 + 6 bits">

`0010` | `000010` | `101100`.

  </Step>
  <Step title="Fill the templates">

`1110`+`0010` = `11100010` = **E2**; `10`+`000010` = `10000010` = **82**; `10`+`101100` =
`10101100` = **AC**. The result is <StepChange>`E2 82 AC`</StepChange>.

  </Step>
</Walkthrough>

In code, each step is a shift and a mask: `0xE0 | (cp >> 12)`, `0x80 | ((cp >> 6) & 0x3F)`,
`0x80 | (cp & 0x3F)`.

### Interactive UTF-8 encoder

Type any text. Each code point is shown with its bytes; in each byte the fixed template bits (lead or
continuation marker) are labelled separately and the payload bits are ringed. The default string has one character of each length.

<Simulator title="UTF-8 encoder" accent="violet" params={[
  { id: "t", label: "Text", kind: "text", value: "Aé€𝄞", maxLength: 24 },
]}>
  {({ t }) => {
    const cps = [...t].map((c) => c.codePointAt(0));
    const bytes = cps.reduce((n, cp) => n + utf8(cp).length, 0);
    const u16 = t.length;
    if (!cps.length) return <p className="kb-sim__note">Type some text.</p>;
    return (
      <div>
        {cps.slice(0, 8).map((cp, k) => {
          const bs = utf8(cp);
          return (
            <div key={`${k}-${cp}`} style={{ marginBottom: "0.7rem" }}>
              <p className="kb-sim__note"><strong>{String.fromCodePoint(cp)}</strong> U+{hex(cp, 4)}: {bs.length} byte{bs.length > 1 ? "s" : ""}, {bs.map((b) => hex(b, 2)).join(" ")}{cp >= 0xd800 && cp <= 0xdfff ? " (lone surrogate: not encodable; a decoder of these bytes emits U+FFFD)" : ""}</p>
              {bs.map((b, i) => {
                const tpl = i === 0 ? LEAD[bs.length][0] : 2;
                const payload = Array.from({ length: 8 - tpl }, (_, j) => j);
                return <SimBits key={i} label={`byte ${i + 1}`} value={b} width={8} fields={[{ label: i === 0 ? "lead" : "cont.", bits: tpl }, { label: "payload", bits: 8 - tpl }]} highlight={payload} />;
              })}
            </div>
          );
        })}
        {cps.length > 8 && <p className="kb-sim__note">Showing the first 8 of {cps.length} code points.</p>}
        <SimBars items={[
          { label: "code points", value: cps.length, max: Math.max(bytes, 1), format: (v) => `${v}` },
          { label: "UTF-16 units", value: u16, max: Math.max(bytes, 1), format: (v) => `${v} (JS .length)` },
          { label: "UTF-8 bytes", value: bytes, max: Math.max(bytes, 1), highlight: true, format: (v) => `${v}` },
        ]} />
      </div>
    );
  }}
</Simulator>

### What the design buys

- **ASCII survives.** Bytes below 0x80 only ever mean ASCII characters, so a UTF-8 file that is all
  ASCII is identical to the ASCII file, and byte-oriented tools that look for `/`, `\n` or `,`
  never match inside a multi-byte character.
- **Self-synchronizing.** A lead byte (`0`, `110`, `1110`, `11110`) can never be confused with a
  continuation byte (`10`). Starting from any byte offset, a decoder skips at most three
  continuation bytes to find the next character boundary.
- **Byte order sorts like code points.** Comparing UTF-8 strings byte by byte gives code point
  order, so `strcmp` and `memcmp` still sort consistently.
- **No byte order.** The code unit is one byte, so there is no big- versus little-endian question.
  UTF-16 and UTF-32 need one: either a labelled form (UTF-16LE, UTF-16BE) or a **byte order mark**
  (U+FEFF at the start) that announces it.

## Decoding and validation

A decoder reads the lead byte, takes the number of continuation bytes it announces, checks each
starts with `10`, and reassembles the payload bits. RFC 3629 makes some byte sequences invalid, and
a decoder must reject or replace them (with U+FFFD, the replacement character `�`), not decode them:

- **Overlong forms.** `C0 AF` would decode to `/` (U+002F) in a naive decoder, but `/` has a shorter,
  1-byte encoding. Accepting overlong forms once let attackers sneak `../` past path filters, so only
  the shortest form is valid. As a result, bytes `C0`, `C1` and `F5`–`FF` never appear in UTF-8.
- **Surrogates.** U+D800 – U+DFFF are reserved for UTF-16 surrogate pairs and are not characters;
  their 3-byte UTF-8 forms (`ED A0 80` and up) are invalid.
- **Beyond U+10FFFF**, truncated sequences, and stray continuation bytes are invalid.

## Pitfalls

- **Length is not characters.** `std::string::size()` counts bytes, JavaScript `.length` and Java
  `String.length()` count UTF-16 units, Python `len()` counts code points. None of them counts what
  a user sees as characters: `é` written as `e` + U+0301 is two code points in every language. Use a
  grapheme-aware library (ICU, `Intl.Segmenter`) when the visible count matters.
- **Truncating at a byte limit.** Cutting a UTF-8 string at byte *n* can split a character and leave
  an invalid tail. Back up to the nearest byte that does not start with `10`.
- **Two spellings of the same text.** `é` can be U+00E9 or `e` + U+0301. They render alike and
  compare unequal; normalize (Unicode NFC) before comparing or using text as a key.
- **Guessing the encoding.** Bytes do not carry their encoding. Declare it: `Content-Type: text/html;
  charset=utf-8` in HTTP, `<meta charset="utf-8">` in HTML, an explicit encoding argument when
  opening files.
- **ASCII case tricks on non-ASCII text.** `c | 0x20` lowercases `A`–`Z` only. Applied to arbitrary
  bytes it corrupts UTF-8; use a Unicode-aware case function.
- **A UTF-8 BOM** (`EF BB BF`) is allowed but unnecessary, and breaks tools that expect the file to
  start with, say, `#!`.

## Check yourself

<Arrange title="Match each code point to its UTF-8 length" slots={["U+0041 (A)", "U+00E9 (é)", "U+20AC (€)", "U+1D11E (𝄞)"]} items={["1 byte", "2 bytes", "3 bytes", "4 bytes"]} accent="violet" />

<Recall
  invariant="Unicode maps characters to code points (U+0000 to U+10FFFF); an encoding maps code points to bytes. In UTF-8 the lead byte announces the length and every continuation byte starts with 10."
  costs={[["UTF-8 bytes per code point", "1 to 4"], ["UTF-16 units per code point", "1 or 2"], ["ASCII in UTF-8", "unchanged, 1 byte"]]}
  reachFor="Mojibake, string-length bugs, truncation, validating untrusted text, choosing an encoding for a file or protocol (UTF-8)."
  trap="Treating bytes, UTF-16 units or code points as user-visible characters." />

## References

- IETF, [RFC 3629: UTF-8, a transformation format of ISO 10646](https://www.rfc-editor.org/rfc/rfc3629) — the byte templates, the U+10FFFF limit, invalid sequences and the overlong-form security note.
- Unicode Consortium, [The Unicode Standard](https://www.unicode.org/versions/latest/), chapter 3 (conformance, encoding forms) and [UAX #15: Normalization Forms](https://www.unicode.org/reports/tr15/).
- Unicode Consortium, [UAX #29: Text Segmentation](https://www.unicode.org/reports/tr29/) — grapheme clusters.

## Related Pages

- [String Fundamentals](../algorithms/strings-and-text/string-fundamentals.md) — what string algorithms cost once the encoding is settled.
- [Bit Manipulation Techniques](./techniques.md) — the masks and shifts the encoder uses.
