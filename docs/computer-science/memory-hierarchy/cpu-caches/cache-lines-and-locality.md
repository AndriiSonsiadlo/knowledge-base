---
id: cache-lines-and-locality
title: Cache Lines and Locality
sidebar_label: Cache Lines and Locality
sidebar_position: 1
tags: [computer-science, memory, cache, locality]
---

# Cache Lines and Locality

A **CPU cache** is a small SRAM memory next to the core that keeps copies of recently used data, so
most loads never wait for DRAM. It does not store single bytes: it stores fixed-size blocks called
**cache lines**, and it fetches a whole line on every miss. That one design choice is why the order
in which a program walks its data can change its speed several times over, with the same arithmetic.
This page explains lines, the levels of cache, and how access patterns use or waste them.

**Prerequisites:** [The Memory Hierarchy](../the-memory-hierarchy.md) (tiers, latency, locality).

## The problem: DRAM latency on every load

On the Intel Core i7-6700 measured on [the hierarchy page](../the-memory-hierarchy.md), a DRAM access
costs about 246 cycles and an L1 hit 4. If each load paid DRAM latency, the core would spend almost
all its time waiting. A cache helps only if it already holds the data before it is asked for, and
locality is how it gets there: fetching a block on the first touch pre-loads the neighbours the
program will most likely touch next.

## The mental model: memory as a row of 64-byte lines

Think of memory as cut into aligned 64-byte blocks. Address `A` lives in the line that starts at
`A` rounded down to a multiple of 64. The cache keeps whole lines; a hit means the line is present,
a miss means the whole line must be brought in from the next level.

<Figure src="/img/cs/memory-hierarchy/cache-hierarchy.png"
        alt="Nested rectangles widening downward: registers and a banked L1 cache inside a CPU core, then a unified L2, a wider unified L3, and main memory at the base"
        caption="One core's view of the levels: each is larger and slower than the one nested inside it." />

On a multicore chip, L1 and usually L2 are **private** to each core and L3 is **shared**:

<Diagram title="Private and shared cache levels" accent="blue" caption="Typical desktop layout, as on the i7-6700: per-core L1 (split into instruction and data) and L2, one shared L3, one memory controller. lstopo shows the real layout of any machine.">
  <DiagramGroup label="Core 0">
    <DiagramNode title="L1i + L1d">32 KB each</DiagramNode>
    <DiagramNode title="L2">256 KB</DiagramNode>
  </DiagramGroup>
  <DiagramGroup label="Core 1">
    <DiagramNode title="L1i + L1d">32 KB each</DiagramNode>
    <DiagramNode title="L2">256 KB</DiagramNode>
  </DiagramGroup>
  <DiagramArrow />
  <DiagramNode title="L3, shared" accent>8 MB, all cores</DiagramNode>
  <DiagramArrow />
  <DiagramNode icon="memory-stick" title="DRAM" />
</Diagram>

Because the same line can sit in two cores' private caches at once, the hardware needs a protocol to
keep the copies consistent; [Cache Coherence and MESI](../cache-coherence-and-mesi.md) owns that.

## How a line gets used, step by step

1. The core issues a load for address `A`. The cache splits `A` into the line address (`A` with the
   low 6 bits cleared) and the **offset** within the line (the low 6 bits).
2. On a hit, the offset selects the bytes from the stored line and the load completes.
3. On a miss, the cache asks the next level for the entire 64-byte line, stores it, then serves the
   load. The following loads to any of the other 63 bytes are hits.
4. If the program walks forward through memory, the hardware **prefetcher** notices the pattern and
   requests the next lines before they are asked for, hiding most of the remaining misses.

The bytes of a line that the program never reads were still fetched. The fraction of each fetched
line that is actually used is the measure of spatial locality.

## Worked example: row order versus column order

A C 2-D array is stored row by row (**row-major**). Summing it row by row reads consecutive
addresses; summing it column by column jumps a whole row between reads.

```c title="traverse.c"
#include <stdio.h>
#define N 1024
static int m[N][N];                     /* 4 MiB: larger than L2 on most desktop CPUs */

long sum_rows(void) {                   /* consecutive addresses: 16 ints per line */
    long s = 0;
    for (int i = 0; i < N; ++i)
        for (int j = 0; j < N; ++j) s += m[i][j];
    return s;
}

long sum_cols(void) {                   /* stride of N * 4 = 4096 bytes: one int per line */
    long s = 0;
    for (int j = 0; j < N; ++j)
        for (int i = 0; i < N; ++i) s += m[i][j];
    return s;
}

int main(void) {
    for (int i = 0; i < N; ++i)
        for (int j = 0; j < N; ++j) m[i][j] = 1;
    printf("%ld %ld\n", sum_rows(), sum_cols());   /* prints 1048576 1048576 */
    return 0;
}
```

Both functions do the same 1,048,576 additions. In `sum_rows`, one miss brings in 16 `int`s, so at
most one access in 16 misses. In `sum_cols`, consecutive accesses are 4096 bytes apart, each lands on
a different line, and by the time the loop returns to the next column the 1024 lines it touched may
have been evicted. Time the two on your own machine: the gap depends on the CPU and its prefetchers,
so this page does not quote one.

The simulator counts lines for a walk over 1024 `int`s at a chosen stride, with no reuse between
lines. It shows how much of each fetched line the program uses.

<Simulator title="Stride versus useful bytes per line" accent="green" caption="Model: 1024 loads of 4-byte ints, 64-byte lines, each line fetched once and never reused. Lines fetched = number of distinct lines the addresses fall in." params={[
  { id: "stride", label: "Stride (elements)", min: 1, max: 32, value: 1 },
]}>
  {({ stride }) => {
    const n = 1024;
    const bytes = stride * 4;
    const lines = bytes >= 64 ? n : Math.ceil((n * bytes) / 64);
    const usedPerLine = (n * 4) / lines;
    return (
      <div>
        <p className="kb-sim__big">{lines} lines fetched for {n} loads ({(usedPerLine / 64 * 100).toFixed(1)}% of fetched bytes used)</p>
        <SimBars items={[
          { label: "Lines fetched", value: lines, max: 1024, highlight: true },
          { label: "Bytes fetched", value: lines * 64, max: 65536, format: (v) => `${v} B` },
          { label: "Bytes used", value: n * 4, max: 65536, format: (v) => `${v} B` },
        ]} />
        <p className="kb-sim__note">Stride {stride} = {bytes} bytes between loads; from 16 elements up, every load is a new line.</p>
      </div>
    );
  }}
</Simulator>

## Misconceptions

- **"A cache holds the variables I used."** It holds whole lines. A one-byte `char` read costs the
  same line fill as reading all 64 bytes around it.
- **"Sequential access only helps because of the cache."** It also lets the prefetcher run ahead and
  keeps DRAM rows open ([RAM Fundamentals](../ram-fundamentals.md)); random access defeats all three.
- **"Line size is always 64 bytes."** It is 64 bytes on current x86-64 and on common Arm server cores,
  but it is a property of the part, not of the ISA. Apple M1 reports 128 bytes (`sysctl hw.cachelinesize`); read
  `sysconf(_SC_LEVEL1_DCACHE_LINESIZE)` or `/sys/devices/system/cpu/cpu0/cache/index0/coherency_line_size`
  on Linux rather than hard-coding it.
- **"Linked structures are as fast as arrays with the same O(n)."** A list of `n` nodes spread over
  memory can touch `n` lines; an array of the same values touches `n/16` for 4-byte elements.

## Recall

<Arrange title="Match the access pattern to the lines it touches (1024 ints, 64-byte lines)" slots={["Stride 1", "Stride 4", "Stride 16", "Stride 32"]} items={["64 lines", "256 lines", "1024 consecutive lines", "1024 lines, every other line skipped"]} />

<Recall
  invariant="The cache moves whole lines; every miss brings in the line around the address, so neighbours become hits."
  costs={[["Sequential 4-byte reads", "1 miss per 16 loads at most"], ["Stride of 64 bytes or more", "1 miss per load without reuse"]]}
  reachFor="Choosing loop order and data layout: walk memory in the order it is stored."
  trap="Counting operations and ignoring lines: column-order traversal does the same work and fetches up to 16 times the bytes." />

## References

- Bryant and O'Hallaron, *Computer Systems: A Programmer's Perspective*, 3rd ed., section 6.2 (locality) and 6.6 (the memory mountain, row versus column traversal).
- Ulrich Drepper, ["What Every Programmer Should Know About Memory"](https://people.freebsd.org/~lstewart/articles/cpumemory.pdf), sections 3 and 6: cache lines, prefetching, and access patterns.
- 7-cpu.com, [Intel Skylake](https://www.7-cpu.com/cpu/Skylake.html): cache sizes and line size for the Core i7-6700.

## Related Pages

- [Mapping and Associativity](./mapping-and-associativity.md): where in the cache a line is allowed to go.
- [Misses and Write Policies](./misses-and-write-policies.md): why lines get evicted and what happens on a write.
