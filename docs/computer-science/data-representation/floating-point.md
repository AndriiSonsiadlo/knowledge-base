---
id: floating-point
title: "Floating Point: IEEE 754"
sidebar_label: Floating Point
sidebar_position: 4
tags: [computer-science, data-representation, floating-point, ieee-754]
---

export const f32 = (bits) => {
  const dv = new DataView(new ArrayBuffer(4));
  dv.setUint32(0, bits >>> 0);
  return dv.getFloat32(0);
};

export const f32bits = (x) => {
  const dv = new DataView(new ArrayBuffer(4));
  dv.setFloat32(0, x);
  return dv.getUint32(0);
};

export const exact = (x) => {
  if (Object.is(x, -0)) return "-0";
  if (!Number.isFinite(x) || x === 0) return String(x);
  return x.toPrecision(25).replace(/0+(e|$)/, "$1").replace(/\.(e|$)/, "$1");
};

# Floating Point: IEEE 754

**Prerequisites:** [Integers and Two's Complement](./integers-and-twos-complement.md) — fixed-width
integers and their ranges.

A 32-bit integer covers about ±2.1 billion in steps of exactly 1. Physics, graphics and machine
learning need something else: values from the size of an atom to the size of a galaxy, where what
matters is the *relative* error, not the absolute one. **Floating point** spends the same 32 or 64
bits on a scientific-notation form instead, a sign, an exponent and a fixed number of significant
bits, so the gap between neighbouring values grows with the values themselves. Nearly every
processor and language implements the formats defined by **IEEE 754** (current edition
IEEE 754-2019). The price is that most decimal fractions, `0.1` included, cannot be stored exactly.

## Scientific notation in base 2

In decimal, 6.02 × 10²³ has a sign, a **significand** (6.02) and an exponent (23). IEEE 754 does
the same in base 2 and normalizes the significand to `1.xxxx`: the value 6.5 is 110.1₂ = 1.101₂ × 2².
Because a normalized binary significand always starts with `1`, that bit is not stored; only the
**fraction** after the point is.

<Diagram title="The fields of a binary32 float" caption="The exponent field stores e + 127 as an unsigned number; the leading 1 of the significand is implied." accent="blue">
  <DiagramRow>
    <DiagramNode title="Sign: 1 bit">0 = positive, 1 = negative. Not two's complement.</DiagramNode>
    <DiagramNode title="Exponent: 8 bits" accent>Biased: stored = e + 127. Codes 0 and 255 are reserved.</DiagramNode>
    <DiagramNode title="Fraction: 23 bits">The bits after the point in 1.fraction.</DiagramNode>
  </DiagramRow>
  <DiagramArrow label="for exponent codes 1 to 254" />
  <DiagramNode variant="pill">value = (−1)^sign × 1.fraction × 2^(exponent − 127)</DiagramNode>
</Diagram>

The exponent is stored with a **bias** instead of in two's complement so that, for non-negative
floats, the bit patterns sort in the same order as the values: a larger exponent is a larger
unsigned field. Hardware can compare such floats with integer comparisons, and sorting code
exploits this.

## binary16, binary32 and binary64

| Format (C/C++ type on mainstream platforms) | Total | Sign | Exponent | Fraction | Bias | Significand precision | Decimal digits that survive a round trip |
|---|---|---|---|---|---|---|---|
| binary16 (`_Float16` in C23 Annex H, `std::float16_t` in C++23, both optional) | 16 | 1 | 5 | 10 | 15 | 11 bits | 3 |
| binary32 (`float`) | 32 | 1 | 8 | 23 | 127 | 24 bits | 6 (`FLT_DIG`) |
| binary64 (`double`) | 64 | 1 | 11 | 52 | 1023 | 53 bits | 15 (`DBL_DIG`) |

Precision counts the implicit leading 1. "Digits that survive" is how many significant decimal
digits you can write in, store, and read back unchanged; going the other way, 9 digits (`float`)
and 17 (`double`) are enough to print a value so that it reads back to the same bits
(`FLT_DECIMAL_DIG`, `DBL_DECIMAL_DIG`).

## Decoding a float, bit by bit

Toggle the 32 bits. The view decodes them the way the hardware does and shows the exact value
stored. Try the default (0.15625), then set the top exponent bit only (`0 10000000 000…`, which is
2.0), then fill the exponent with ones.

<Simulator title="binary32 decoder" accent="blue" params={[
  { id: "b", label: "Bits", kind: "bits", width: 32, value: 0x3e200000, fields: [{ label: "sign", bits: 1 }, { label: "exponent", bits: 8 }, { label: "fraction", bits: 23 }] },
]}>
  {({ b }) => {
    const sign = b >>> 31;
    const ex = (b >>> 23) & 255;
    const fr = b & 0x7fffff;
    const v = f32(b);
    let kind, formula;
    if (ex === 255) { kind = fr ? "NaN (exponent all ones, fraction non-zero)" : "Infinity (exponent all ones, fraction zero)"; formula = "special value"; }
    else if (ex === 0) { kind = fr ? "Subnormal (exponent all zeros): no implicit 1, exponent fixed at −126" : "Zero (exponent and fraction all zeros)"; formula = `(−1)^${sign} × 0.${fr.toString(2).padStart(23, "0").replace(/0+$/, "") || "0"}₂ × 2^−126`; }
    else { kind = "Normal number"; formula = `(−1)^${sign} × 1.${fr.toString(2).padStart(23, "0").replace(/0+$/, "") || "0"}₂ × 2^(${ex} − 127 = ${ex - 127})`; }
    return (
      <div>
        <div className="kb-sim__big">{Number.isNaN(v) ? "NaN" : exact(v)}</div>
        <p className="kb-sim__note">{kind}</p>
        <p className="kb-sim__note">sign = {sign}, exponent field = {ex}, fraction field = 0x{fr.toString(16).toUpperCase().padStart(6, "0")}</p>
        <p className="kb-sim__note">{formula}</p>
      </div>
    );
  }}
</Simulator>

The reserved exponent codes give the special values. With bias *B* (127 for binary32):

| Exponent field | Fraction | Meaning |
|---|---|---|
| 1 … 2*B* (1 … 254) | any | Normal: (−1)^s × 1.f × 2^(field − *B*) |
| 0 | 0 | ±0 (both signs exist and compare equal) |
| 0 | ≠ 0 | Subnormal: (−1)^s × 0.f × 2^(1 − *B*), the **gradual underflow** range below the smallest normal |
| all ones (255) | 0 | ±Infinity, e.g. `1.0f / 0.0f` |
| all ones (255) | ≠ 0 | NaN (Not a Number), e.g. `0.0 / 0.0`, `sqrt(-1)` |

## Encoding 0.1, and why `0.1 + 0.2 != 0.3`

1/10 has a factor of 5 in its denominator, so in base 2 it repeats forever, the way 1/3 does in
decimal: 0.1 = 0.000110011001100…₂ = 1.100110011…₂ × 2⁻⁴.

<Walkthrough title="Encoding 0.1 as binary32" accent="blue">
  <Step title="Normalize">

0.1 = <StepChange>1.10011001100110011001100 1100…₂ × 2⁻⁴</StepChange>. The pattern `1100` repeats
forever.

  </Step>
  <Step title="Sign and exponent">

Sign = `0`. Exponent field = −4 + 127 = 123 = <StepChange>`01111011`</StepChange>.

  </Step>
  <Step title="Round the fraction to 23 bits">

The 23 bits after the point are `10011001100110011001100`; the bits beyond them are `1100…`,
more than half a unit, so the default rounding (round to nearest, ties to even) rounds up:
<StepChange>`10011001100110011001101`</StepChange>.

  </Step>
  <Step title="The stored value">

Bits `0 01111011 10011001100110011001101` = `0x3DCCCCCD`, which is exactly
<StepChange>0.100000001490116119384765625</StepChange>. Every later computation starts from this
value, not from 0.1.

  </Step>
</Walkthrough>

Type a decimal number to see what `float` and `double` actually store, and how far off it is.
Integers up to 2^24 (float) and 2^53 (double) are exact; try `16777217` to see the first one that
is not.

<Simulator title="What actually gets stored" accent="violet" params={[
  { id: "t", label: "Decimal number", kind: "text", value: "0.1" },
]}>
  {({ t }) => {
    const x = Number(t.trim());
    if (t.trim() === "" || Number.isNaN(x)) return <p className="kb-sim__note">Type a number such as 0.1, 0.5, 1e-40 or 16777217.</p>;
    const s = f32(f32bits(x));
    const hex = f32bits(x).toString(16).toUpperCase().padStart(8, "0");
    return (
      <div>
        <SimBits label="float bits" value={f32bits(x)} width={32} fields={[{ label: "s", bits: 1 }, { label: "exponent", bits: 8 }, { label: "fraction", bits: 23 }]} />
        <p className="kb-sim__note"><strong>float</strong> (0x{hex}) stores {exact(s)}{Number.isFinite(s) && s !== x ? `, error ${(s - x).toExponential(2)}` : s === x ? ", exactly" : ""}</p>
        <p className="kb-sim__note"><strong>double</strong> stores {exact(x)}</p>
        <p className="kb-sim__note">Digits shown are the exact stored value, to at most 25 significant digits.</p>
      </div>
    );
  }}
</Simulator>

The same rounding happens to 0.2 and 0.3 as `double`s. The two rounding errors in 0.1 and 0.2 add
up, and the sum rounds to the `double` just above the one nearest 0.3:

```cpp title="point_three.cpp"
#include <cmath>
#include <cstdio>

int main() {
    double a = 0.1 + 0.2;
    std::printf("%.17g\n%.17g\n", a, 0.3);       // 0.30000000000000004 / 0.29999999999999999
    std::printf("%d\n", a == 0.3);                // 0
    std::printf("%d\n", std::fabs(a - 0.3) <= 1e-9 * std::fabs(0.3));  // 1: relative tolerance

    double nan = std::nan("");
    std::printf("%d %d\n", nan == nan, std::isnan(nan));          // 0 1
    std::printf("%d\n", 0.0 == -0.0);                              // 1
    float big = 16777216.0f;                                       // 2^24
    std::printf("%.1f\n", big + 1.0f);                             // 16777216.0: 1 is below the gap
}
```

Output with GCC 15.2 on x86-64 Linux (`g++ -std=c++20`):

```text
0.30000000000000004
0.29999999999999999
0
1
0 1
1
16777216.0
```

## The gaps grow with the value

A `float` has 24 significant bits at every scale, so the distance to the next representable value
doubles each time the exponent goes up by one. Near 1.0 the gap is 2⁻²³ ≈ 1.19 × 10⁻⁷ (that is
`FLT_EPSILON`); between 2²⁴ and 2²⁵ it is 2, which is why `16777216.0f + 1.0f` rounds back to
16777216. Move the exponent and watch the gap:

<Simulator title="Spacing between neighbouring floats" accent="amber" params={[
  { id: "e", label: "Exponent e (values in [2^e, 2^(e+1)))", min: -20, max: 40, value: 0 },
]}>
  {({ e }) => {
    const gap = 2 ** (e - 23);
    return (
      <div>
        <p className="kb-sim__note">Values from 2^{e} = {exact(2 ** e)} up to 2^{e + 1}</p>
        <div className="kb-sim__big">gap = 2^{e - 23} = {exact(gap)}</div>
        <SimBars items={[
          { label: "gap (log₂)", value: e - 23 + 43, max: 60, highlight: true, format: () => `2^${e - 23}` },
          { label: "gap ÷ value", value: 1, max: 1, format: () => "2^−23, always" },
        ]} />
        <p className="kb-sim__note">{gap >= 1 ? `Not every integer in this range is a float: only multiples of ${exact(gap)}.` : "The absolute gap grows with the exponent while the relative gap stays at 2^−23: precision is proportional to size."}</p>
      </div>
    );
  }}
</Simulator>

This is the right model for floating-point error: a result is correct to about one part in 2²⁴
(`float`) or 2⁵³ (`double`) *of its own size*. IEEE 754 requires the basic operations (+, −, ×, ÷,
square root) to be **correctly rounded**: the result is the exact mathematical answer rounded to
the nearest representable value. The errors come from the rounding, and from accumulating it.

## Pitfalls

- **Comparing with `==`.** Two computations that are mathematically equal often differ in the last
  bit. Compare with a tolerance scaled to the values (relative), not a fixed `1e-9` (absolute),
  which is too tight for large values and too loose for tiny ones.
- **NaN breaks ordering.** Every comparison with NaN is false, including `nan == nan`. A NaN in data
  passed to `std::sort` violates its strict-weak-ordering requirement, which is undefined behavior.
  Filter with `std::isnan` first.
- **Money in binary floating point.** Cents do not have exact binary representations, and errors
  accumulate across many additions. Use integer minor units or a decimal type (`DECIMAL` in SQL,
  `decimal.Decimal` in Python, `BigDecimal` in Java).
- **Addition is not associative.** `(1e20 + -1e20) + 1` is 1, `1e20 + (-1e20 + 1)` is 0. Reordering
  a sum (as `-ffast-math` and parallel reductions do) can change the result.
- **Catastrophic cancellation.** Subtracting two nearly equal values cancels their leading digits
  and leaves mostly rounding error; rearrange the formula when you can.
- **Subnormals can be slow.** On many x86 processors arithmetic producing or consuming subnormals
  takes a much slower microcode path. Some code sets flush-to-zero (FTZ/DAZ) modes to avoid it,
  giving up gradual underflow.

## Check yourself

<Arrange title="Match each binary32 bit pattern to its value" slots={["0 01111111 000…0", "1 10000000 000…0", "0 11111111 000…0", "0 00000000 000…0"]} items={["1.0", "−2.0", "+Infinity", "+0.0"]} accent="blue" />

<Recall
  invariant="value = (−1)^s × 1.f × 2^(e − bias); exponent all zeros means zero or subnormal, all ones means infinity or NaN. Each basic operation is correctly rounded."
  costs={[["binary32 (float)", "1 + 8 + 23 bits, bias 127, 6-9 significant digits"], ["binary64 (double)", "1 + 11 + 52 bits, bias 1023, 15-17 significant digits"], ["Gap near x (double)", "about x × 2^−52"]]}
  reachFor="Explaining surprising numeric results, choosing between float and double, writing a tolerance comparison."
  trap="0.1 is not stored as 0.1: test floats with a relative tolerance, never with ==." />

## References

- IEEE, [754-2019 — IEEE Standard for Floating-Point Arithmetic](https://ieeexplore.ieee.org/document/8766229) — formats (section 3), correctly rounded operations (section 5), default rounding (section 4.3).
- ISO C, `<float.h>` characteristics (`FLT_DIG`, `DBL_DIG`, `FLT_EPSILON`, `*_DECIMAL_DIG`), as summarized on [cppreference: Numeric limits](https://en.cppreference.com/w/c/types/limits).
- David Goldberg, ["What Every Computer Scientist Should Know About Floating-Point Arithmetic"](https://docs.oracle.com/cd/E19957-01/806-3568/ncg_goldberg.html), ACM Computing Surveys, 1991.
- Randal E. Bryant and David R. O'Hallaron, *Computer Systems: A Programmer's Perspective*, 3rd ed., section 2.4.

## Related Pages

- [Integers and Two's Complement](./integers-and-twos-complement.md) — the fixed-step alternative, and why integers are the right type for money.
- [Floating Point and DSP on Cortex-M](../../embedded/02-processor-architecture/floating-point-and-dsp.md) — what a microcontroller FPU does with these formats.
