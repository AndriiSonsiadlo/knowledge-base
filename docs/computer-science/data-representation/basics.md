---
id: basics
title: Binary, Hex, and Bitwise Building Blocks
sidebar_label: Basics
sidebar_position: 2
tags: [computer-science, data-representation, binary, hexadecimal, bitwise]
---

# Binary, Hex, and Bitwise Building Blocks

**Prerequisites:** [How Computers Work](../how-computers-work.md) — memory holds only bits, and
only the program decides what they mean.

Memory stores bits and nothing else. The byte `0x41` is the integer 65, the letter `A`, part of a
floating-point number or part of an instruction, depending only on the code that reads it. Before
any of those meanings, you need three tools: positional binary (what a row of bits is worth as a
number), hexadecimal (how people write bits without miscounting them) and the six bitwise
operators (how code reads and changes individual bits). Every later page in this folder is built
from these.

## A row of bits is a sum of powers of two

In decimal, `305` means 3×100 + 0×10 + 5×1. Binary is the same rule with base 2: bit *i* (counting
from 0 on the right) is worth 2^*i*. An *n*-bit row can therefore hold 2^*n* different patterns,
the unsigned values `0` to `2^n - 1`.

| Term | Meaning |
|---|---|
| **Bit** | One binary digit, `0` or `1`. |
| **Nibble** | 4 bits, exactly one hex digit. |
| **Byte** | 8 bits, two hex digits. The smallest addressable unit of memory on mainstream machines. |
| **Word** | The width a CPU's general-purpose registers handle natively: 64 bits on x86-64 and Arm64. |
| **LSB / MSB** | Least significant bit (bit 0, worth 1) and most significant bit (the highest, worth 2^(n-1)). |

Flip bits in the row below and watch the place values add up.

<Simulator title="An 8-bit row and its value" accent="blue" params={[
  { id: "x", label: "Bits", kind: "bits", width: 8, value: 0b10110010 },
]}>
  {({ x }) => {
    const parts = [];
    for (let i = 7; i >= 0; i--) if ((x >> i) & 1) parts.push(`${2 ** i}`);
    return (
      <div>
        <SimBits value={x} width={8} fields={[{ label: "high nibble", bits: 4 }, { label: "low nibble", bits: 4 }]} />
        <div className="kb-sim__big">{x}</div>
        <p className="kb-sim__note">= {parts.length ? parts.join(" + ") : "0"}</p>
        <p className="kb-sim__note">hex 0x{x.toString(16).toUpperCase().padStart(2, "0")}: high nibble {(x >> 4).toString(2).padStart(4, "0")} = {(x >> 4).toString(16).toUpperCase()}, low nibble {(x & 15).toString(2).padStart(4, "0")} = {(x & 15).toString(16).toUpperCase()}</p>
      </div>
    );
  }}
</Simulator>

## Hex is binary grouped by four

Because 16 = 2^4, every hex digit stands for exactly four bits, with no carries between groups.
Converting is a lookup per nibble, which decimal never allows: the decimal digits of a number do
not line up with any group of its bits. Hex is notation for people; the hardware never sees it.

| Hex | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | A | B | C | D | E | F |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Bits | 0000 | 0001 | 0010 | 0011 | 0100 | 0101 | 0110 | 0111 | 1000 | 1001 | 1010 | 1011 | 1100 | 1101 | 1110 | 1111 |

### Worked conversion: `0xDA6F`

1. **Hex to binary**, one nibble at a time: `D A 6 F` → `1101 1010 0110 1111`.
2. **Hex to decimal**, by place value: 13×16³ + 10×16² + 6×16 + 15 = 53248 + 2560 + 96 + 15 = **55919**.
3. **Decimal to hex**, by repeated division: 55919 ÷ 16 = 3494 r 15 (F), 3494 ÷ 16 = 218 r 6,
   218 ÷ 16 = 13 r 10 (A), 13 ÷ 16 = 0 r 13 (D). Read the remainders bottom-up: `DA6F`.

Two bytes, four hex digits, sixteen bits: a hex dump shows a byte as exactly two characters, which
is why every debugger, packet capture and memory dump uses it.

## The six bitwise operators

This page is the canonical home for the operators; [Bit Manipulation
Techniques](./techniques.md) builds patterns from them. Each operator works on every bit position
independently, except the shifts, which move bits between positions.

| Operator | C/C++ | Bit rule | Typical job |
|---|---|---|---|
| AND | `a & b` | 1 only where both are 1 | Keep selected bits, clear the rest (masking) |
| OR | `a \| b` | 1 where either is 1 | Force selected bits to 1 |
| XOR | `a ^ b` | 1 where they differ | Flip selected bits; find differences |
| NOT | `~a` | Invert every bit | Build "everything except" masks |
| Left shift | `a << n` | Move bits n places up, fill with 0 | Multiply by 2^n; build a mask `1u << i` |
| Right shift | `a >> n` | Move bits n places down | Divide unsigned values by 2^n; extract a field |

Set two operands and an operator. The bits of the result that differ from `a` are ringed, which is
the thing to watch: AND can only clear bits of `a`, OR can only set them, XOR flips exactly where
`b` has a 1.

<Simulator title="Bitwise operators on two bytes" accent="violet" params={[
  { id: "a", label: "a", kind: "bits", width: 8, value: 0b11001010 },
  { id: "b", label: "b (or shift amount n = b mod 8)", kind: "bits", width: 8, value: 0b01011100 },
  { id: "op", label: "Operator", value: "and", options: [
    { value: "and", label: "a & b" }, { value: "or", label: "a | b" }, { value: "xor", label: "a ^ b" },
    { value: "not", label: "~a" }, { value: "shl", label: "a << n" }, { value: "shr", label: "a >> n" },
  ] },
]}>
  {({ a, b, op }) => {
    const n = b % 8;
    const r = { and: a & b, or: a | b, xor: a ^ b, not: ~a & 255, shl: (a << n) & 255, shr: a >> n }[op];
    const changed = [];
    for (let i = 0; i < 8; i++) if (((r ^ a) >> i) & 1) changed.push(i);
    const usesB = op === "and" || op === "or" || op === "xor";
    return (
      <div>
        <SimBits label="a" value={a} width={8} />
        {usesB && <SimBits label="b" value={b} width={8} />}
        {(op === "shl" || op === "shr") && <p className="kb-sim__note">n = {n}</p>}
        <SimBits label="result" value={r} width={8} highlight={changed} />
        <p className="kb-sim__note">{a} {usesB ? `${{ and: "&", or: "|", xor: "^" }[op]} ${b}` : op === "not" ? "(NOT)" : `${op === "shl" ? "<<" : ">>"} ${n}`} = {r} (0x{r.toString(16).toUpperCase().padStart(2, "0")}){op === "shl" && a << n > 255 ? `; bits shifted past bit 7 are lost (the true product is ${a << n})` : ""}</p>
      </div>
    );
  }}
</Simulator>

The simulator works on 8-bit values. In C and C++ the operands are first promoted to at least
`int`, which changes the answer for `~` and for shifts; the pitfalls below show how.

```cpp title="bitwise.cpp"
#include <cstdint>
#include <cstdio>

int main() {
    std::uint8_t a = 0b1100'1010;  // 202
    std::uint8_t b = 0b0101'1100;  // 92
    std::printf("%d %d %d\n", a & b, a | b, a ^ b);        // 72 222 150
    std::printf("%d\n", ~a);                                // -203: a was promoted to int
    std::printf("%d\n", static_cast<std::uint8_t>(~a));     // 53: truncated back to 8 bits
    std::printf("%d %d\n", a << 2, a >> 2);                 // 808 50: << on int keeps the high bits
}
```

Output with GCC 15.2 (`g++ -std=c++20`):

```text
72 222 150
-203
53
808 50
```

## Pitfalls

- **Operands are promoted before the operator runs.** In C and C++, `uint8_t` and `uint16_t`
  operands become `int` first (the integer promotions, C++ [conv.prom]). `~a` on a
  byte is therefore a negative `int`, and `a << 2` does not lose high bits until you store the
  result back into a byte. [Integers and Two's Complement](./integers-and-twos-complement.md) covers
  why that `int` is negative.
- **Literal types are not their digit count.** `0xFF` is an `int`, not a byte; `0xFFFFFFFF` does
  not fit a 32-bit `int`, so its type is `unsigned int`. Add `u`/`ull` suffixes when building masks
  so the type is what you meant.
- **Shifting by the full width or more is undefined.** `x << 32` on a 32-bit `x` is undefined
  behavior in C and C++ ([expr.shift]); on x86-64 the hardware masks the count to 5 bits for 32-bit operands (6 bits for 64-bit), so it
  often looks like `x << 0`, which is worse than a crash.
- **Precedence.** `x & 1 == 0` parses as `x & (1 == 0)`, because `==` binds tighter than `&`.
  Parenthesize: `(x & 1) == 0`.
- **Binary literals are newer than hex.** `0b1010` and the digit separator `'` are standard since
  C++14; in C, binary literals arrived with C23. Older C compilers accept `0b` only as an extension.

## Check yourself

<Arrange title="Match each job to the operator that does it" slots={["Clear every bit not in the mask", "Force the mask bits to 1", "Flip the mask bits", "Multiply an unsigned value by 8"]} items={["x & mask", "x | mask", "x ^ mask", "x << 3"]} accent="violet" />

<Recall
  invariant="Bit i is worth 2^i; one hex digit is exactly one nibble. AND clears, OR sets, XOR flips, shifts move bits between positions."
  costs={[["Distinct values in n bits", "2^n"], ["Hex digits per byte", "2"], ["Hex to binary", "one table lookup per digit"]]}
  reachFor="Reading a hex dump, building or testing a mask, extracting a field from a register or header."
  trap="Forgetting integer promotion: `~` on a `uint8_t` yields a negative `int`, not a byte." />

## References

- ISO C++ working draft, [\[expr.shift\]](https://eel.is/c++draft/expr.shift), [\[conv.prom\]](https://eel.is/c++draft/conv.prom) and [\[lex.icon\]](https://eel.is/c++draft/lex.icon) — shift rules, integer promotion, literal types and binary literals.
- Randal E. Bryant and David R. O'Hallaron, *Computer Systems: A Programmer's Perspective*, 3rd ed., section 2.1.

## Related Pages

- [Integers and Two's Complement](./integers-and-twos-complement.md) — what the top bit means once values can be negative.
- [Bit Manipulation Techniques](./techniques.md) — set/clear/test patterns, flags, popcount built from these operators.
- [Bitwise Operators in C++](../../programming/cpp/02-language-fundamentals/operators/bitwise.md) — the language reference: operator overloading, `std::bitset`.
