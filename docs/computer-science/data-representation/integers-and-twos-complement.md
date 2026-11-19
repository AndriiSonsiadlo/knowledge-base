---
id: integers-and-twos-complement
title: "Integers & Two's Complement"
sidebar_label: Integers & Two's Complement
sidebar_position: 3
tags: [computer-science, data-representation, integers, twos-complement, overflow]
---

# Integers & Two's Complement

**Prerequisites:** [Binary, Hex, and Bitwise Building Blocks](./basics.md) — place values and the
bitwise operators.

An 8-bit register has 256 patterns. As unsigned numbers they mean 0 to 255, but programs also need
−1, −100 and so on, and the hardware has no ninth bit for a minus sign. Some patterns must be given
negative meanings, and the choice decides how much circuitry addition needs, how many zeros exist
and what happens when a result does not fit. Every mainstream CPU makes the same choice, **two's
complement**, and C++20 and C23 now require it. This page shows why it won and where it bites:
overflow, mixed signed/unsigned arithmetic, and widening.

## The top bit has a negative weight

In an *n*-bit two's complement number, the most significant bit has place value **−2^(n−1)**
instead of +2^(n−1). Every other bit keeps its positive value. For 8 bits the weights are:

| Bit | 7 | 6 | 5 | 4 | 3 | 2 | 1 | 0 |
|---|---|---|---|---|---|---|---|---|
| Unsigned weight | 128 | 64 | 32 | 16 | 8 | 4 | 2 | 1 |
| Signed weight | **−128** | 64 | 32 | 16 | 8 | 4 | 2 | 1 |

So `1111 1111` is −128 + 127 = **−1**, and `1000 0000` is **−128**, the most negative value. The
two readings agree whenever the top bit is 0, and differ by exactly 256 (2^n) when it is 1. Flip
the bits and compare the readings:

<Simulator title="One byte, two readings" accent="blue" params={[
  { id: "x", label: "Bits", kind: "bits", width: 8, value: 0b11111011 },
]}>
  {({ x }) => {
    const s = x >= 128 ? x - 256 : x;
    const terms = [];
    for (let i = 7; i >= 0; i--) if ((x >> i) & 1) terms.push(i === 7 ? "−128" : `${2 ** i}`);
    return (
      <div>
        <SimBits value={x} width={8} fields={[{ label: "−128", bits: 1 }, { label: "64 … 1", bits: 7 }]} />
        <SimBars items={[
          { label: "unsigned", value: x, max: 255, format: (v) => `${v}` },
          { label: "signed (|value|)", value: Math.abs(s), max: 128, highlight: true, format: () => `${s}` },
        ]} />
        <p className="kb-sim__note">signed = {terms.length ? terms.join(" + ") : "0"} = {s}</p>
        <p className="kb-sim__note">{x >= 128 ? `Top bit set: signed = unsigned − 256 = ${x} − 256 = ${s}.` : "Top bit clear: both readings are the same number."}</p>
      </div>
    );
  }}
</Simulator>

The 8-bit range is therefore −128 to 127: one more negative value than positive, because zero
takes one of the non-negative patterns. In general an *n*-bit signed integer holds
−2^(n−1) to 2^(n−1) − 1.

## Why this encoding won

Think of the 256 patterns as a clock face. Adding 1 moves one step clockwise; after `1111 1111`
comes `0000 0000`. An *n*-bit adder already does arithmetic modulo 2^n, because it simply drops the
carry out of the top bit. Two's complement assigns −1 to the pattern one step before 0, −2 to the
one before that, and so on, so **the ordinary unsigned adder also gives correct signed results**.

| Scheme | How −5 is stored (8 bits) | Zeros | Adder |
|---|---|---|---|
| Sign-magnitude | `1000 0101` (sign bit + magnitude) | Two (+0, −0) | Must compare signs and subtract magnitudes |
| Ones' complement | `1111 1010` (invert every bit) | Two (+0 = `0000 0000`, −0 = `1111 1111`) | Needs an end-around carry |
| **Two's complement** | `1111 1011` (invert, then add 1) | One | The unsigned adder, unchanged |

Sign-magnitude is not dead: IEEE 754 floats use a sign bit, which is why they have both +0 and −0
(see [Floating Point](./floating-point.md)).

### Negation: invert and add one

Because `x + ~x` is all ones (−1), it follows that `~x + 1 = −x`. Worked for 5:

<Walkthrough title="Negating 5 in 8 bits" accent="blue">
  <Step title="Start">

`5` = `0000 0101`.

  </Step>
  <Step title="Invert every bit">

`~5` = <StepChange>`1111 1010`</StepChange>, which reads as −128 + 122 = −6. Inverting alone gives
−x − 1.

  </Step>
  <Step title="Add one">

`1111 1010 + 1` = <StepChange>`1111 1011`</StepChange> = −128 + 123 = **−5**.

  </Step>
  <Step title="Check by adding 5">

`0000 0101 + 1111 1011` = `1 0000 0000`. The ninth bit falls off the 8-bit adder, leaving
<StepChange>`0000 0000`</StepChange>. The same circuit that adds unsigned numbers computed 5 + (−5) = 0.

  </Step>
</Walkthrough>

The one value this fails for is the most negative: −(−128) would be +128, which does not exist.
Inverting `1000 0000` and adding 1 gives `1000 0000` again.

## Overflow: carry versus signed overflow

The adder produces the same bits whichever reading you use, but whether the result is *correct*
depends on the reading:

- **Unsigned overflow** happens when the true sum is above 2^n − 1. The adder reports it as a
  **carry** out of the top bit (the x86 `CF` flag).
- **Signed overflow** happens when two operands of the same sign give a result of the other sign.
  The CPU reports it separately (x86 `OF`). The carry out of the top bit says nothing about it.

Add two bytes and see which flag fires. Try 100 + 100 (signed overflow, no carry), 200 + 100
(carry, no signed overflow) and 128 + 128 (both).

<Simulator title="8-bit adder: one sum, two verdicts" accent="amber" params={[
  { id: "a", label: "a", kind: "bits", width: 8, value: 100 },
  { id: "b", label: "b", kind: "bits", width: 8, value: 100 },
]}>
  {({ a, b }) => {
    const r = (a + b) & 255;
    const sg = (v) => (v >= 128 ? v - 256 : v);
    const carry = a + b > 255;
    const ovf = sg(a) + sg(b) !== sg(r);
    return (
      <div>
        <SimBits label="a" value={a} width={8} />
        <SimBits label="b" value={b} width={8} />
        <SimBits label="a + b" value={r} width={8} highlight={[7]} />
        <p className="kb-sim__note"><strong>Unsigned:</strong> {a} + {b} = {a + b}; the byte holds {r}. {carry ? "Wrong: carry out of bit 7 (CF = 1)." : "Correct (CF = 0)."}</p>
        <p className="kb-sim__note"><strong>Signed:</strong> {sg(a)} + {sg(b)} = {sg(a) + sg(b)}; the byte holds {sg(r)}. {ovf ? "Wrong: signed overflow (OF = 1)." : "Correct (OF = 0)."}</p>
      </div>
    );
  }}
</Simulator>

The hardware wraps either way. What a *language* does with that wrap is a separate decision:

| Language rule | Unsigned overflow | Signed overflow |
|---|---|---|
| C and C++ | Defined: wraps modulo 2^n | **Undefined behavior** ([expr.pre]); the compiler may assume it never happens |
| Rust (release build) | Wraps; panics in debug builds | Same as unsigned; `wrapping_*`, `checked_*` methods make intent explicit |
| Java | No unsigned `int` type | Defined: wraps (JLS §15.18.2) |
| Python | Integers are arbitrary precision: no overflow | Same |

C++20 made the *representation* two's complement (P1236R1, [basic.fundamental], with the modulo rule in [conv.integral]) but kept signed
overflow undefined, so optimizers can keep assuming `i + 1 > i`. Conversions that do not fit, on
the other hand, became defined: since C++20, `static_cast<int8_t>(200)` is −56 (the value modulo
2^8), where before it was implementation-defined.

## Widening and mixing types

**Sign extension.** Widening a signed value copies its top bit into the new high bits:
`int8_t` −5 (`1111 1011`) becomes `int16_t` `1111 1111 1111 1011`, still −5. Widening an unsigned
value fills with zeros: `uint8_t` 251 becomes `0000 0000 1111 1011`. x86 has an instruction for each
(`movsx`, `movzx`).

**Mixed signed and unsigned.** When a binary operator gets an `int` and an `unsigned int`, the C and
C++ usual arithmetic conversions turn the `int` into `unsigned int` ([expr.arith.conv]). −1 becomes
4294967295:

```cpp title="mixed.cpp"
#include <cstdio>
#include <cstdint>
#include <vector>

int main() {
    int a = -1;
    unsigned b = 0;
    std::printf("%s\n", a < b ? "a < b" : "a >= b");          // a >= b: a became 4294967295

    std::int8_t s = -5;
    std::uint8_t u = static_cast<std::uint8_t>(s);
    std::printf("%d %d\n", static_cast<std::int16_t>(s), u);  // -5 251: sign- vs zero-extension

    std::vector<int> v;                                       // empty: v.size() is 0
    std::printf("%zu\n", v.size() - 1);                       // 18446744073709551615 on 64-bit
}
```

Output with GCC 15.2 on x86-64 Linux (`g++ -std=c++20`):

```text
a >= b
-5 251
18446744073709551615
```

The last line is the classic loop bug: `for (size_t i = 0; i < v.size() - 1; ++i)` runs about
2^64 times on an empty vector. GCC warns about the first comparison with `-Wall`
(`-Wsign-compare`); it does not warn about the subtraction.

## Pitfalls

- **Overflow checks written after the fact.** `if (x + 1 < x)` tests for something that is undefined
  for signed `x`, so the compiler may delete the test. Check before the operation
  (`x > INT_MAX - 1`) or use `__builtin_add_overflow` (GCC, Clang) or C23 `ckd_add`.
- **`abs(INT_MIN)` and `-INT_MIN`.** There is no positive counterpart, so both overflow.
- **Midpoint overflow.** `(lo + hi) / 2` overflows when `lo + hi` exceeds the type even though both
  fit; use `lo + (hi - lo) / 2` or C++20 `std::midpoint`. This bug sat in the JDK's binary search
  for years ([binary search](../algorithms/searching/binary-search.md) has the details).
- **Promotion before shifting.** `uint8_t p = 0x80; p << 24` promotes `p` to `int` and shifts a 1
  into the sign bit. That is undefined in C (C99 through C23, 6.5.7). In C++14 and C++17 (and C++11
  after defect report CWG 1457) the value fits the corresponding unsigned type, so it is converted to
  `int`, an implementation-defined conversion; since C++20 it is fully defined (modulo 2^32,
  [expr.shift]). Cast to `uint32_t` first.
- **Right-shifting a negative value.** Since C++20 `>>` on a signed value is an arithmetic shift
  (rounds toward minus infinity: `-5 >> 1` is −3, while `-5 / 2` is −2). Before C++20 and in C it is
  implementation-defined.

## Check yourself

<Arrange title="Match each 8-bit pattern to its two's complement value" slots={["0111 1111", "1000 0000", "1111 1111", "1111 1011"]} items={["127", "−128", "−1", "−5"]} accent="blue" />

<Recall
  invariant="The top bit is worth −2^(n−1); all other bits keep their weights. −x = ~x + 1. One adder serves signed and unsigned."
  costs={[["n-bit signed range", "−2^(n−1) … 2^(n−1) − 1"], ["n-bit unsigned range", "0 … 2^n − 1"], ["Signed overflow in C/C++", "undefined behavior"], ["Unsigned overflow in C/C++", "wraps modulo 2^n"]]}
  reachFor="Reading a negative number in a hex dump, choosing an integer type, writing an overflow check."
  trap="Comparing `int` with `unsigned`: the negative side silently becomes a huge positive value." />

## References

- ISO C++ working draft: [\[basic.fundamental\]](https://eel.is/c++draft/basic.fundamental) (ranges, two's complement), [\[expr.pre\]](https://eel.is/c++draft/expr.pre) (overflow is undefined), [\[expr.arith.conv\]](https://eel.is/c++draft/expr.arith.conv) (usual arithmetic conversions), [\[expr.shift\]](https://eel.is/c++draft/expr.shift).
- JF Bastien, [P1236R1: Alternative Wording for P0907R4 Signed Integers are Two's Complement](https://www.open-std.org/jtc1/sc22/wg21/docs/papers/2018/p1236r1.html) — the C++20 change.
- Java Language Specification, [§15.18.2 Additive Operators for Numeric Types](https://docs.oracle.com/javase/specs/jls/se21/html/jls-15.html#jls-15.18.2).
- Intel, *Intel 64 and IA-32 Architectures Software Developer's Manual*, Vol. 1, section 3.4.3.1 (status flags CF and OF).
- Randal E. Bryant and David R. O'Hallaron, *Computer Systems: A Programmer's Perspective*, 3rd ed., sections 2.2–2.3.

## Related Pages

- [Floating Point](./floating-point.md) — the other numeric encoding, with a sign bit instead of a negative weight.
- [Bit Manipulation Techniques](./techniques.md) — tricks such as `x & -x` that depend on two's complement.
- [Signedness in C++](../../programming/cpp/03-types-and-values/signedness.md) — the language-level rules and idioms.
