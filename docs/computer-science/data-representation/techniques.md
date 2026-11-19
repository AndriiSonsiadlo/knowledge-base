---
id: techniques
title: Bit Manipulation Techniques
sidebar_label: Techniques
sidebar_position: 6
tags: [computer-science, data-representation, bit-manipulation, bitmasks, algorithms]
---

export const PATTERNS = {
  set: { expr: "x | (1u << i)", mask: (i) => 1 << i, op: (x, m) => x | m, why: "OR with 1 forces bit i on; OR with 0 leaves the others." },
  clear: { expr: "x & ~(1u << i)", mask: (i) => ~(1 << i) & 255, op: (x, m) => x & m, why: "AND with 0 forces bit i off; AND with 1 leaves the others." },
  toggle: { expr: "x ^ (1u << i)", mask: (i) => 1 << i, op: (x, m) => x ^ m, why: "XOR with 1 flips bit i; XOR with 0 leaves the others." },
  test: { expr: "x & (1u << i)", mask: (i) => 1 << i, op: (x, m) => x & m, why: "AND keeps only bit i: the result is non-zero exactly when bit i was set." },
  dropLow: { expr: "x & (x - 1)", mask: (_, x) => (x - 1) & 255, op: (x, m) => x & m, why: "x - 1 turns the lowest 1 into 0 and the 0s below it into 1s; AND keeps the bits above." },
  isoLow: { expr: "x & -x", mask: (_, x) => -x & 255, op: (x, m) => x & m, why: "-x = ~x + 1 agrees with x only at the lowest 1; AND keeps just that bit." },
};

# Bit Manipulation Techniques

**Prerequisites:** [Binary, Hex, and Bitwise Building Blocks](./basics.md) — the six bitwise
operators (defined there, used here); [Integers and Two's Complement](./integers-and-twos-complement.md)
— why `-x` equals `~x + 1`.

Hardware registers, file permissions, network header flags and compact sets all store several
yes/no facts in one integer, one fact per bit. Reading or changing one of them without disturbing
the others needs a **mask**, a value with 1s exactly at the bit positions you care about, and the
right operator to combine it with. A handful of patterns built this way cover almost all
real code. Each runs in one or two instructions with no branches, and each is worth recognising
on sight in someone else's code.

## One mask, four operations

To act on bit *i*, build the mask `1u << i` (a single 1 at position *i*). Then the operator chooses
the action, because of how each operator treats a 0 in the mask: AND with 1 and OR or XOR with 0
leave a bit unchanged, so only the masked position is affected.

<Diagram title="From one mask to four operations" accent="green">
  <DiagramNode variant="pill" accent>mask = 1u &lt;&lt; i</DiagramNode>
  <DiagramArrow />
  <DiagramRow>
    <DiagramNode title="Set">x | mask</DiagramNode>
    <DiagramNode title="Clear">x &amp; ~mask</DiagramNode>
    <DiagramNode title="Toggle">x ^ mask</DiagramNode>
    <DiagramNode title="Test">(x &amp; mask) != 0</DiagramNode>
  </DiagramRow>
</Diagram>

Two more patterns work on the **lowest set bit** without knowing where it is, using the borrow that
subtraction propagates through trailing zeros:

- `x & (x - 1)` **clears** the lowest set bit. If it gives 0, `x` had at most one set bit, so
  `x != 0 && (x & (x - 1)) == 0` tests for a power of two.
- `x & -x` **isolates** the lowest set bit (keeps it, clears all others). Use it on unsigned
  types: for a signed `int`, `-INT_MIN` overflows, which is undefined. Fenwick trees use it to
  step between ranges.

Pick a pattern, set `x` and `i`, and watch which bits change.

<Simulator title="Bit patterns on one byte" accent="green" params={[
  { id: "x", label: "x", kind: "bits", width: 8, value: 0b01101000 },
  { id: "i", label: "Bit index i", min: 0, max: 7, value: 2 },
  { id: "p", label: "Pattern", value: "set", options: [
    { value: "set", label: "Set bit i" }, { value: "clear", label: "Clear bit i" },
    { value: "toggle", label: "Toggle bit i" }, { value: "test", label: "Test bit i" },
    { value: "dropLow", label: "Clear lowest set bit" }, { value: "isoLow", label: "Isolate lowest set bit" },
  ] },
]}>
  {({ x, i, p }) => {
    const P = PATTERNS[p];
    const m = P.mask(i, x);
    const r = P.op(x, m) & 255;
    const changed = [];
    for (let k = 0; k < 8; k++) if (((r ^ x) >> k) & 1) changed.push(k);
    return (
      <div>
        <div className="kb-sim__big">{P.expr}</div>
        <SimBits label="x" value={x} width={8} />
        <SimBits label={p === "dropLow" ? "x - 1" : p === "isoLow" ? "-x" : p === "clear" ? "~mask" : "mask"} value={m} width={8} />
        <SimBits label="result" value={r} width={8} highlight={changed} />
        <p className="kb-sim__note">{x} → {p === "test" ? `${r} (${r ? "bit is set" : "bit is clear"})` : r}. {P.why}</p>
        {p === "dropLow" && <p className="kb-sim__note">{x !== 0 && r === 0 ? "Result is 0, so x is a power of two." : x === 0 ? "x = 0 has no set bit." : "Result is non-zero, so x is not a power of two."}</p>}
      </div>
    );
  }}
</Simulator>

## Worked example: counting set bits

**Popcount**, the number of 1 bits, answers "how many flags are on" or "how many elements are in
this bit set". Brian Kernighan's loop applies `x & (x - 1)` until nothing is left, so it runs once
per *set* bit rather than once per bit:

```cpp title="popcount_loop.cpp"
int popcount_loop(unsigned x) {
    int n = 0;
    while (x != 0) {
        x &= x - 1;   // clear the lowest set bit
        ++n;
    }
    return n;
}
```

Traced on x = 104 = `0110 1000` (bit 7 on the left):

<Trace title="Kernighan's popcount on 0110 1000" accent="green" speed={1500} frames={[
  { cells: [0, 1, 1, 0, 1, 0, 0, 0], active: [1, 2, 4], vars: { x: 104, n: 0 }, note: "x = 104 has three set bits (highlighted). Bit 7 is on the left." },
  { cells: [0, 1, 1, 0, 1, 0, 0, 0], marks: { 4: "lowest" }, active: [4], vars: { x: 104, n: 0 }, note: "x - 1 = 103 = 0110 0111: the borrow turns the lowest 1 (bit 3) into 0 and the three 0s below into 1s." },
  { cells: [0, 1, 1, 0, 0, 0, 0, 0], done: [4], vars: { x: 96, n: 1 }, note: "x & (x - 1) = 0110 0000 = 96. One bit gone, n = 1." },
  { cells: [0, 1, 1, 0, 0, 0, 0, 0], marks: { 2: "lowest" }, active: [2], vars: { x: 96, n: 1 }, note: "Lowest set bit is now bit 5. x - 1 = 0101 1111." },
  { cells: [0, 1, 0, 0, 0, 0, 0, 0], done: [2, 4], vars: { x: 64, n: 2 }, note: "x = 0100 0000 = 64, n = 2." },
  { cells: [0, 0, 0, 0, 0, 0, 0, 0], done: [1, 2, 4], vars: { x: 0, n: 3 }, note: "64 & 63 = 0, n = 3. The loop ran three times for three set bits, not eight." },
]} />

In production, use the standard function. C++20 `std::popcount` (GCC and Clang also offer
`__builtin_popcount`) compiles to the single `POPCNT` instruction when the target has it, for
example x86-64 with `-mpopcnt` or `-march=native` on a CPU that supports it.

## C++20 `<bit>` functions and flag sets

C++20 `<bit>` names the common patterns, so the intent is readable and the compiler picks the best
instruction:

```cpp title="bits.cpp"
#include <bit>
#include <cstdint>
#include <cstdio>

enum Perm : unsigned { Read = 1u << 0, Write = 1u << 1, Exec = 1u << 2 };

int main() {
    std::uint32_t x = 0b0110'1000;                         // 104
    std::printf("%u %u %u %u\n",
        x | (1u << 2), x & ~(1u << 3), x ^ (1u << 0), (x >> 5) & 1u);   // 108 96 105 1
    std::printf("%u %u\n", x & (x - 1), x & -x);           // 96 8
    std::printf("%d %d\n", std::popcount(x), std::has_single_bit(x));   // 3 0
    std::printf("%d %d\n", std::countr_zero(x), std::bit_width(x));     // 3 7

    unsigned p = Read | Write;
    p |= Exec;
    p &= ~Write;
    std::printf("%u %d\n", p, (p & Exec) != 0);            // 5 1
}
```

Output with GCC 15.2 (`g++ -std=c++20`):

```text
108 96 105 1
96 8
3 0
3 7
5 1
```

| Pattern | Hand-written | C++20 `<bit>` |
|---|---|---|
| Count set bits | Kernighan loop | `std::popcount(x)` |
| Power of two? | `x && !(x & (x - 1))` | `std::has_single_bit(x)` |
| Index of lowest set bit | loop or `__builtin_ctz` | `std::countr_zero(x)` |
| Bits needed to hold x | loop | `std::bit_width(x)` |
| Rotate | `(x << n) \| (x >> (32 - n))` (wrong for n = 0) | `std::rotl(x, n)` |

The flags at the end of the program are the most common use: a set of up to 32 or 64 booleans in
one integer, combined with `|`, removed with `& ~`, tested with `&`. Unix permission bits and TCP
header flags are stored this way. When the set is larger than a word, `std::bitset<N>` or
`std::vector<bool>` hold it.

## Pitfalls

- **`x & (x - 1)` versus `x & -x`.** The first clears the lowest set bit; the second keeps only it.
  They are easy to swap, and both give a plausible-looking number.
- **Shift count out of range.** `1u << i` with `i >= 32` (for a 32-bit type) is undefined
  behavior. The hand-written rotate above hits this for `n = 0`; `std::rotl` does not.
- **Signed masks.** `1 << 31` shifts into the sign bit of an `int` (undefined in C; implementation-defined in C++14/17, and in C++11 after
  CWG 1457; defined since C++20; see [expr.shift]) and
  `~` on a signed value gives a negative number. Build masks from unsigned literals (`1u`, `1ull`).
- **Wrong width for the mask.** `x & ~(1u << 3)` on a `uint64_t` clears the upper 32 bits too, because `~(1u << 3)` is a 32-bit value that is
  zero-extended. Use `1ull` or `UINT64_C(1)`.
- **XOR swap.** `a ^= b; b ^= a; a ^= b;` swaps without a temporary but zeroes the value when `a`
  and `b` are the same object, and is not faster than `std::swap` on modern compilers. Do not use it.

## Check yourself

<Arrange title="Match each expression to what it does" slots={["x & (x - 1)", "x & -x", "x | (1u << i)", "x & ~(1u << i)", "x ^ (1u << i)"]} items={["Clear the lowest set bit", "Keep only the lowest set bit", "Set bit i", "Clear bit i", "Toggle bit i"]} accent="green" />

<Recall
  invariant="Build a mask with 1s where you act; | sets, & ~ clears, ^ flips, & tests. x - 1 borrows through the trailing zeros of x."
  costs={[["Set / clear / toggle / test", "one or two instructions"], ["Kernighan popcount", "one iteration per set bit"], ["std::popcount with POPCNT", "one instruction"]]}
  reachFor="Flags and permission sets, compact sets of small integers, power-of-two checks, Fenwick tree index steps."
  trap="A 32-bit mask on a 64-bit value: ~(1u << i) silently clears the upper half." />

## References

- Henry S. Warren Jr., *Hacker's Delight*, 2nd ed., Addison-Wesley, 2012 — chapter 2 (rightmost-bit manipulation) and chapter 5 (counting bits).
- cppreference, [`<bit>`](https://en.cppreference.com/w/cpp/header/bit) — `std::popcount`, `std::has_single_bit`, `std::countr_zero`, `std::bit_width`, `std::rotl`.
- Brian W. Kernighan and Dennis M. Ritchie, *The C Programming Language*, 2nd ed., exercise 2-9 — the `x &= (x - 1)` bit-count observation.

## Related Pages

- [Segment Trees and Fenwick Trees](../algorithms/data-structures/segment-trees-and-fenwick.md) — `x & -x` as the index step of a Fenwick tree.
- [Register-Level Programming](../../embedded/04-bare-metal-programming/register-level-programming.md) — the same masks applied to hardware registers.
- [Bitwise Operators in C++](../../programming/cpp/02-language-fundamentals/operators/bitwise.md) — the language reference.
