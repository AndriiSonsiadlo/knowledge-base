---
id: multicore-and-parallelism
title: Multicore and Parallelism
sidebar_label: Multicore and Parallelism
sidebar_position: 6
tags: [computer-science, cpu, multicore, smt, amdahl]
---

# Multicore and Parallelism

For decades, each new processor ran old programs faster without any change to them: higher clock
rates, deeper pipelines, wider out-of-order cores. In the mid-2000s that stopped. Raising the clock
further cost more power and heat than a chip could dissipate, and extracting more parallelism from a
single instruction stream gave diminishing returns. Chipmakers spent the extra transistors on more
cores instead. That moved the burden to software: a program now gets faster only if it has work that
can run in parallel. This page explains what a multicore chip shares, what SMT adds, and the law
that bounds how much more cores can help.

**Prerequisites:** [Superscalar Issue](./superscalar-and-out-of-order/superscalar-issue.md)
(parallelism inside one core), [The Memory Hierarchy](../memory-hierarchy/the-memory-hierarchy.md).

## Why the clock stopped rising

The dynamic power of CMOS logic is roughly proportional to C x V² x f: switched capacitance, supply
voltage squared, and frequency (Hennessy and Patterson, chapter 1). A higher frequency generally
needs a higher voltage, so power rises much faster than speed. Two cores at a moderate clock can
deliver more total work within the same power budget than one core pushed to its limit, *if* the
work can be split. This is the **power wall**.

## What a multicore chip shares

<Diagram title="A typical multicore package" accent="green" caption="Private caches per core, a shared last-level cache, one path to memory. The exact sharing varies by chip: lstopo shows your machine's real layout.">
  <DiagramRow>
    <DiagramGroup label="Core 0">
      <DiagramNode icon="cpu" title="Pipeline, registers" />
      <DiagramNode icon="layers" title="L1, L2 (private)" />
    </DiagramGroup>
    <DiagramGroup label="Core 1">
      <DiagramNode icon="cpu" title="Pipeline, registers" />
      <DiagramNode icon="layers" title="L1, L2 (private)" />
    </DiagramGroup>
  </DiagramRow>
  <DiagramArrow label="coherence keeps the private copies consistent" />
  <DiagramNode icon="layers" title="Shared L3" accent>All cores on the chip (or a cluster of them)</DiagramNode>
  <DiagramArrow />
  <DiagramNode icon="memory-stick" title="Memory controller and DRAM">Shared bandwidth</DiagramNode>
</Diagram>

- **Cores** are complete, independent pipelines, each running its own instruction stream.
- **Private caches** need a coherence protocol so that two cores never act on different values for
  the same address; that protocol and its cost are on
  [Cache Coherence and MESI](../memory-hierarchy/cache-coherence-and-mesi.md).
- **Shared resources** (the last-level cache and memory bandwidth) are why a memory-bound program
  stops scaling well before it runs out of cores.
- On larger machines memory is attached to specific sockets, so some memory is closer than other
  memory: [NUMA](../memory-hierarchy/numa-and-memory-topology.md).

<Figure src="/img/cs/cpu-architecture/topology-hwloc.png" alt="An lstopo topology map of a 32-core machine: two sockets, each holding two NUMA nodes, each node with its own L3 cache shared by eight cores" caption="An lstopo map of a two-socket, 32-core machine. Run lstopo-no-graphics (hwloc package) to see your own." />

## SMT: two threads, one core

**Simultaneous multithreading (SMT)**, which Intel markets as Hyper-Threading, makes one physical core
appear as two (or more) logical CPUs. Each logical CPU has its own architectural registers and PC;
they share the execution units, caches and most of the pipeline. When one thread stalls on a cache
miss, the other's instructions fill the idle units. SMT raises the utilization of one core; it does
not double its capacity, and two threads competing for the same units or the same cache can each run
slower than alone.

## Amdahl's law

Split a program's single-core run time into a fraction `p` that can be parallelized and `1 - p` that
cannot. On `N` cores, the parallel part takes `p / N` and the serial part is unchanged, so (Amdahl,
1967):

$$
\text{Speedup}(N) = \frac{1}{(1 - p) + p / N}
$$

As `N` grows, the speedup approaches `1 / (1 - p)`. The serial fraction alone sets the ceiling.

<Simulator title="Amdahl's law" accent="green" caption="Ideal model: perfect division of the parallel part, no communication or synchronization cost. Real programs do worse." params={[
  { id: "p", label: "Parallel fraction (p)", min: 0, max: 1, step: 0.01, value: 0.9, format: (v) => `${Math.round(v * 100)}%` },
  { id: "n", label: "Cores (N)", min: 1, max: 128, value: 8 },
]}>
  {({ p, n }) => {
    const s = 1 / (1 - p + p / n);
    const cap = p < 1 ? 1 / (1 - p) : Infinity;
    return <SimBars items={[
      { label: "Speedup", value: s, max: 128, highlight: true, format: (v) => `${v.toFixed(2)}x` },
      { label: "Ceiling (N infinite)", value: Math.min(cap, 128), max: 128, format: () => (cap === Infinity ? "unbounded" : `${cap.toFixed(1)}x`) },
      { label: "Efficiency (speedup / N)", value: s / n, max: 1, format: (v) => `${(v * 100).toFixed(0)}%` },
    ]} />;
  }}
</Simulator>

Try p = 0.9 and slide N from 8 to 128: the speedup moves from 4.7x to 9.3x while efficiency falls
from 59% to 7%. Now set N = 8 and raise p from 0.9 to 0.99: the speedup jumps to 7.5x. Shrinking the
serial part beats adding cores.

## Worked example: where the time goes

A program takes 100 s on one core: 10 s reading input in one thread, 85 s of independent per-item
work, 5 s merging results under one lock.

<Walkthrough title="Applying Amdahl to a real profile" accent="green">
  <Step title="Find p">

Only the per-item work parallelizes: p = 85 / 100 = <StepChange>0.85</StepChange>. The reading and the
locked merge are serial: 15 s.

  </Step>
  <Step title="16 cores">

Time = 15 + 85 / 16 = 20.3 s. Speedup <StepChange>4.9x</StepChange> on 16 cores.

  </Step>
  <Step title="The ceiling">

With infinite cores: 15 s, speedup 1 / 0.15 = <StepChange>6.7x</StepChange>. No machine does better.

  </Step>
  <Step title="Fix the serial part instead">

Parallelize reading (say down to 2 s) and give each thread a private result merged once at the end
(1 s): serial 3 s. On 16 cores: 3 + 85 / 16 = 8.3 s, speedup <StepChange>12x</StepChange> on the same hardware.

  </Step>
</Walkthrough>

**Gustafson's law** (1988) is the counterpoint: in practice people use more cores to solve *bigger*
problems in the same time, and the parallel part usually grows with the problem while the serial
part does not. Both are true; they answer different questions (fixed problem vs fixed time).

## Misconceptions

- **"Twice the cores, half the time."** Only for p = 1 and no shared-resource contention.
- **"SMT doubles the cores."** It shares one core's execution units between two threads.
- **"Independent variables cannot slow each other down."** Two threads writing different variables
  on the same cache line force that line to bounce between cores (**false sharing**); see
  [Cache Coherence and MESI](../memory-hierarchy/cache-coherence-and-mesi.md).

## Recall

<Arrange title="Order these from most to least speedup on 64 cores" items={["p = 0.99", "p = 0.95", "p = 0.90", "p = 0.50"]} />

<Recall
  invariant="Speedup(N) = 1 / ((1 - p) + p / N); it never exceeds 1 / (1 - p), whatever N is."
  costs={[["p = 0.9, N = 8", "4.7x"], ["p = 0.9, N infinite", "10x"], ["p = 0.99, N = 64", "39x"]]}
  reachFor="Deciding whether to buy more cores or to remove a serial bottleneck (a global lock, single-threaded input)."
  trap="Measuring speedup on a small input and extrapolating. Serial setup and shared memory bandwidth often dominate as N grows." />

## References

- G. Amdahl, "Validity of the Single Processor Approach to Achieving Large Scale Computing Capabilities", AFIPS 1967.
- J. Gustafson, "Reevaluating Amdahl's Law", *Communications of the ACM* 31(5), 1988.
- Hennessy and Patterson, *Computer Architecture: A Quantitative Approach*, chapter 1 (power and energy, dynamic power) and chapter 5 (multiprocessors).
- D. Tullsen, S. Eggers, H. Levy, "Simultaneous Multithreading: Maximizing On-Chip Parallelism", ISCA 1995.

## Related Pages

- [Why Memory Reordering Happens](./memory-ordering/why-reordering-happens.md): what cores sharing memory can observe about each other.
- [Atomic Operations in Hardware](./atomic-operations-in-hardware.md): how cores update shared data safely.
- [Processes and Threads](../operating-systems/processes-and-threads.md): how the OS puts threads on cores.
