---
id: the-memory-hierarchy
title: The Memory Hierarchy
sidebar_label: The Memory Hierarchy
sidebar_position: 1
tags: [computer-science, memory, ram, cache, locality]
---

# The Memory Hierarchy

A core can start a new instruction every fraction of a nanosecond, but a load that has to go all the
way to DRAM takes tens of nanoseconds. No single memory technology is fast, large and cheap at once,
so computers stack several: a few hundred bytes of registers, tens of kilobytes of L1 cache, megabytes
of L2 and L3, gigabytes of DRAM, then terabytes of flash or disk. The **memory hierarchy** is that
stack, and **locality of reference** is the property of real programs that makes it work. This page
explains both, gives measured numbers for one named CPU, and shows how to compute what a program
actually pays per access.

**Prerequisites:** [Pipelining](../cpu-architecture/pipelining.md) (a load that misses stalls the
instructions that need its value).

## The problem: speed, size and cost pull apart

Fast memory is built from SRAM cells next to the core; big memory is built from DRAM cells on
separate chips ([RAM Fundamentals](./ram-fundamentals.md) explains why the two technologies differ).
Distance costs time too: a signal that has to leave the chip, cross the board and come back cannot
arrive in one cycle. So the fastest memory is necessarily small and close, and the largest is
necessarily slow and far.

<Figure src="/img/cs/memory-hierarchy/memory-hierarchy.png"
        alt="A pyramid of memory tiers: processor registers at the narrow top, then cache, RAM, flash, hard drives, and tape backup at the wide base"
        caption="Capacity grows downward; speed and cost per bit grow upward. Everything from RAM up loses its contents without power."
        />

The pyramid also splits along a second line: everything from RAM upward is **volatile** and loses its
contents when power goes, everything below survives. That boundary is why
[filesystems](../storage/filesystems-basics.md) and database
[durability](../databases/transactions-and-acid.md) are hard problems rather than bookkeeping.

## The mental model: each tier caches the one below

Every tier holds a copy of a small part of the tier below it. A request goes down only as far as it
has to, and the data it finds is copied into each faster tier on the way back, so the next request
for it stops earlier.

<Diagram flow title="One load that misses every cache" accent="blue" caption="The request travels down until a tier has the data; the line is then filled into each tier on its way back to the core.">
  <DiagramNode icon="cpu" title="Core" accent>Issues a load for address A.</DiagramNode>
  <DiagramArrow label="miss" />
  <DiagramNode title="L1 data cache">Private to the core, checked first.</DiagramNode>
  <DiagramArrow label="miss" />
  <DiagramNode title="L2 cache">Private, larger, slower.</DiagramNode>
  <DiagramArrow label="miss" />
  <DiagramNode title="L3 cache">Shared by all cores on the chip.</DiagramNode>
  <DiagramArrow label="miss" />
  <DiagramNode icon="memory-stick" title="DRAM">Returns the 64-byte line containing A.</DiagramNode>
</Diagram>

The hardware moves data between caches and DRAM in fixed blocks called **cache lines** (64 bytes on
current x86-64 and Arm server cores), never single bytes. That detail is what turns locality into
speed, and [Cache Lines and Locality](./cpu-caches/cache-lines-and-locality.md) owns it.

## Locality: why a small cache catches most accesses

A cache can only help if the program asks for the same data again, or for data next to it. Real
programs do both:

- **Temporal locality:** data used now is likely to be used again soon (a loop counter, the top of
  the stack, a hot object).
- **Spatial locality:** data near what was just used is likely to be used next (the next array
  element, the next instruction, the next field of a struct).

A loop summing an array has both: the accumulator is reused every iteration, and each element sits
next to the previous one, so one 64-byte line fetched for `a[0]` also serves `a[1]` to `a[15]` when
the elements are 4-byte `int`s. Code that hops through memory at random, like a linked list whose
nodes were allocated far apart, has neither, and every hop can go all the way down to DRAM.

## Measured latencies for one CPU

Latencies differ between microarchitectures, so the numbers below are for one named part, measured
with a pointer-chasing benchmark by 7-cpu.com: an Intel Core i7-6700 (Skylake) running at 4.0 GHz.
At 4.0 GHz one cycle is 0.25 ns.

| Tier (i7-6700) | Size | Measured load-to-use latency |
|---|---|---|
| L1 data cache | 32 KB per core, 8-way | 4 cycles (1 ns) |
| L2 cache | 256 KB per core, 4-way | 12 cycles (3 ns) |
| L3 cache | 8 MB shared, 16-way | 42 cycles (10.5 ns) |
| DRAM | system memory | 42 cycles + 51 ns (about 61.5 ns, 246 cycles) |

Flash and disk sit thousands of times further away still, but their latency depends on the device and
the access pattern; the [Storage](/knowledge-base/docs/computer-science/storage) pages cover them.

Switch between the views below. On a linear scale the caches are invisible next to DRAM, which is the
point: one DRAM access costs as much as about 60 L1 hits.

<Simulator title="Latency ladder, Intel Core i7-6700 at 4.0 GHz" accent="blue" caption="Source: 7-cpu.com Skylake page (i7-6700, 4.0 GHz). DRAM is 42 cycles plus 51 ns; at 0.25 ns per cycle that is 61.5 ns. 'Human scale' stretches one cycle to one second." params={[
  { id: "unit", label: "Show", value: "ns", options: [{ value: "ns", label: "Nanoseconds" }, { value: "cyc", label: "Core cycles" }, { value: "human", label: "Human scale (1 cycle = 1 s)" }] },
  { id: "scale", label: "Bar scale", value: "lin", options: [{ value: "lin", label: "Linear" }, { value: "log", label: "Logarithmic" }] },
]}>
  {({ unit, scale }) => {
    const tiers = [["L1 hit", 4], ["L2 hit", 12], ["L3 hit", 42], ["DRAM", 246]];
    const fmt = (c) => unit === "ns" ? `${(c * 0.25).toFixed(c * 0.25 < 10 ? 2 : 1)} ns` : unit === "cyc" ? `${c} cycles` : c < 60 ? `${c} s` : `${Math.floor(c / 60)} min ${c % 60} s`;
    const len = (c) => scale === "lin" ? c : Math.log10(c);
    return <SimBars items={tiers.map(([label, c]) => ({ label, value: len(c), max: len(246), highlight: label === "DRAM", format: () => fmt(c) }))} />;
  }}
</Simulator>

## Worked example: average memory access time

What a program pays per load depends on how often each tier misses. The standard model
(Hennessy and Patterson, *Computer Architecture: A Quantitative Approach*, chapter 2) is the
**average memory access time**:

$$
\text{AMAT} = t_{L1} + m_{L1}\,\bigl(t_{L2} + m_{L2}\,(t_{L3} + m_{L3}\, t_{DRAM})\bigr)
$$

where $t$ is each tier's hit latency and $m$ is its **local miss rate**, the fraction of the requests
reaching that tier that it cannot serve. Take the i7-6700 numbers above and a program where L1 misses
5% of loads, L2 misses 40% of what reaches it, and L3 misses 50%:

1. L3 level: $42 + 0.5 \times 246 = 165$ cycles for a request that reaches L3.
2. L2 level: $12 + 0.4 \times 165 = 78$ cycles for a request that reaches L2.
3. L1 level: $4 + 0.05 \times 78 = 7.9$ cycles per load.

A 95% L1 hit rate still almost doubles the average cost over a pure L1 hit. Move the sliders: the
L1 miss rate dominates, because every other term is multiplied by it.

<Simulator title="Average memory access time" accent="green" caption="AMAT model from Hennessy and Patterson, ch. 2, with i7-6700 latencies from 7-cpu.com: L1 4, L2 12, L3 42, DRAM 246 cycles. Miss rates are local to each level. Ignores overlap between misses, which out-of-order cores exploit." params={[
  { id: "m1", label: "L1 miss rate", min: 0, max: 0.5, step: 0.01, value: 0.05, format: (v) => `${(v * 100).toFixed(0)}%` },
  { id: "m2", label: "L2 local miss rate", min: 0, max: 1, step: 0.05, value: 0.4, format: (v) => `${(v * 100).toFixed(0)}%` },
  { id: "m3", label: "L3 local miss rate", min: 0, max: 1, step: 0.05, value: 0.5, format: (v) => `${(v * 100).toFixed(0)}%` },
]}>
  {({ m1, m2, m3 }) => {
    const l3 = 42 + m3 * 246;
    const l2 = 12 + m2 * l3;
    const amat = 4 + m1 * l2;
    const c = (v) => `${v.toFixed(1)} cycles`;
    return (
      <div>
        <p className="kb-sim__big">AMAT = {amat.toFixed(1)} cycles ({(amat * 0.25).toFixed(2)} ns)</p>
        <SimBars items={[
          { label: "Pure L1 hit", value: 4, max: 250, format: c },
          { label: "Request reaching L2", value: l2, max: 250, format: c },
          { label: "Request reaching L3", value: l3, max: 250, format: c },
          { label: "AMAT per load", value: amat, max: 250, highlight: true, format: c },
        ]} />
        <p className="kb-sim__note">Fraction of loads that reach DRAM: {(m1 * m2 * m3 * 100).toFixed(2)}%</p>
      </div>
    );
  }}
</Simulator>

## Misconceptions

- **"More RAM makes a program faster."** Only if it was paging to disk. Once the working set fits,
  speed depends on how much of it fits in the caches and how it is accessed.
- **"The hierarchy is managed by the programmer."** Caches are filled and evicted by hardware;
  DRAM-to-disk movement is managed by the OS through
  [virtual memory](./virtual-memory-and-paging.md). What the programmer controls is the access
  pattern, and that decides the miss rates.
- **"Latency numbers are universal constants."** The table above is one CPU at one clock. Another
  part can differ by a factor of two at any level; measure the machine you care about (7-cpu.com
  and Intel's MLC tool are two ways).
- **"An out-of-order core hides DRAM latency."** It overlaps independent misses, but a load whose
  address depends on the previous load (pointer chasing) cannot start early, and pays the full latency
  each time.

## Recall

<Arrange title="Order the tiers from fastest to slowest" items={["Registers", "L1 cache", "L2 cache", "L3 cache", "DRAM", "SSD"]} />

<Recall
  invariant="Each tier holds copies of a small part of the tier below; locality makes most requests stop at a fast tier."
  costs={[["L1 hit (i7-6700)", "4 cycles"], ["L2 hit", "12 cycles"], ["L3 hit", "42 cycles"], ["DRAM", "about 246 cycles (61.5 ns)"]]}
  reachFor="Explaining why two programs doing the same arithmetic run at very different speeds: count where their loads are served."
  trap="Quoting one latency table as universal; numbers belong to a named CPU at a named clock." />

## References

- 7-cpu.com, [Intel Skylake](https://www.7-cpu.com/cpu/Skylake.html): cache sizes, associativity and measured latencies for the Core i7-6700 at 4.0 GHz.
- Hennessy and Patterson, *Computer Architecture: A Quantitative Approach*, 6th ed., chapter 2 and appendix B: average memory access time and multilevel caches.
- Bryant and O'Hallaron, *Computer Systems: A Programmer's Perspective*, 3rd ed., chapter 6: locality and the memory hierarchy.

## Related Pages

- [RAM Fundamentals](./ram-fundamentals.md): why SRAM is fast and small and DRAM is dense and slow.
- [Cache Lines and Locality](./cpu-caches/cache-lines-and-locality.md): how caches turn locality into hits.
- [Virtual Memory and Paging](./virtual-memory-and-paging.md): the tier boundary between DRAM and disk.
