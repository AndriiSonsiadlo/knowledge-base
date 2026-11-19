---
id: out-of-order-execution
title: Out-of-Order Execution
sidebar_label: Out-of-Order Execution
sidebar_position: 3
tags: [computer-science, cpu, out-of-order, register-renaming, reorder-buffer]
---

# Out-of-Order Execution

An in-order core stops when the next instruction's input is not ready, even if ten independent
instructions sit right behind it. The worst case is a load that misses the cache: everything behind
it waits, though most of it has nothing to do with the load. An **out-of-order (OoO)** core lets any
instruction whose inputs are ready run first, then puts the results back in program order before
anyone can see them. The program cannot tell the difference, except that it runs faster.

**Prerequisites:** [Superscalar Issue](./superscalar-issue.md),
[Branch Prediction](./branch-prediction.md).

## The idea: in-order outside, dataflow inside

<Diagram title="An out-of-order core" accent="violet" caption="Only the middle runs out of order. Instructions enter in program order and leave (retire) in program order.">
  <DiagramGroup label="In order">
    <DiagramNode icon="target" title="Fetch and decode">Several instructions per cycle, along the predicted path.</DiagramNode>
    <DiagramNode icon="shuffle" title="Rename">Architectural registers mapped to physical registers.</DiagramNode>
  </DiagramGroup>
  <DiagramArrow label="placed in the scheduler and the reorder buffer" />
  <DiagramGroup label="Out of order">
    <DiagramNode icon="timer" title="Scheduler">Holds instructions until their inputs are ready.</DiagramNode>
    <DiagramNode icon="cpu" title="Execution units">ALUs, load/store units, multipliers. Any ready instruction goes.</DiagramNode>
  </DiagramGroup>
  <DiagramArrow label="results marked complete" />
  <DiagramGroup label="In order">
    <DiagramNode icon="check" title="Retire" accent>From the head of the reorder buffer: results become architectural state.</DiagramNode>
  </DiagramGroup>
</Diagram>

Three structures make it work: renaming removes false dependencies, the scheduler releases
instructions by data readiness, and the reorder buffer restores program order. The scheme descends
from Tomasulo's algorithm for the IBM System/360 Model 91 (1967); the reorder buffer was added by
Smith and Pleszkun (1985) to make exceptions precise.

## Step 1: register renaming

Programs reuse a small number of register names. That creates dependencies that are about names,
not data:

| Kind | Example | Real dependency? |
|---|---|---|
| Read after write (RAW) | `add x1, ...` then `sub ..., x1, ...` | Yes: the second needs the first's value |
| Write after read (WAR) | `mul ..., x5, ...` then `add x5, ...` | No: only the name `x5` is shared |
| Write after write (WAW) | `add x1, ...` then `ld x1, ...` | No: only the final value matters |

The core has many more **physical registers** than the ISA's **architectural registers**. The
rename stage keeps a table from each architectural name to the physical register holding its newest
value. Every instruction that writes a register gets a fresh physical one. WAR and WAW conflicts
disappear because the two writes no longer share storage; only RAW remains.

<Walkthrough title="Renaming four instructions" accent="violet" caption="Physical registers p1, p2, ... are handed out in order. Initially x1 to x9 map to p1 to p9.">
  <Step title="mul x4, x5, x6">

Reads `x5 → p5`, `x6 → p6`. Writes `x4`: allocate <StepChange>`x4 → p10`</StepChange>.
Renamed: `mul p10, p5, p6`.

  </Step>
  <Step title="add x5, x7, x8">

Writes `x5`, which `mul` still needs to read. Allocate <StepChange>`x5 → p11`</StepChange>.
Renamed: `add p11, p7, p8`. The `mul` keeps reading `p5`, so `add` may run first: the WAR conflict is gone.

  </Step>
  <Step title="sub x9, x4, x5">

Reads `x4 → p10` (from `mul`) and `x5 → p11` (from `add`). Writes <StepChange>`x9 → p12`</StepChange>.
Renamed: `sub p12, p10, p11`. These are true RAW dependencies and remain.

  </Step>
  <Step title="add x4, x1, x1">

Writes `x4` again: <StepChange>`x4 → p13`</StepChange>. The earlier `p10` stays alive until `sub`
has read it. WAW on `x4` is gone; both writes can be in flight together.

  </Step>
</Walkthrough>

## Step 2: the scheduler

Renamed instructions wait in the **scheduler** (also called reservation stations or the issue
queue). Each one watches for its input physical registers to be produced. When all its inputs are
ready and an execution unit of the right kind is free, it issues, regardless of where it sits in
program order. This is dataflow execution: the dependency graph, not the program text, decides the
order.

## Step 3: the reorder buffer and retirement

Every instruction also gets an entry, in program order, in the **reorder buffer (ROB)**, a circular
queue. When an instruction finishes executing, its entry is marked complete. Only the oldest entry
(the **head**) may **retire**: its result becomes the official architectural state, and the physical
register holding the previous value of the same name is freed. Retirement is in order, so state
visible to software always matches some point in program order.

That rule is what makes speculation safe. If a branch at the head turns out mispredicted, or an
instruction faults, every younger entry is simply discarded. None of them changed architectural
state, so the program sees a **precise exception**: everything before the faulting instruction
happened, nothing after it did.

## Worked example: a cache miss, hidden

The trace below follows five instructions (I1 to I5, listed in the code block) through a ROB; the label under a cell marks the ROB head. The load misses the cache; for the example
it takes 4 cycles and everything else takes 1 (illustrative latencies, not any chip's).

```text
I1: ld   x1, 0(x10)     # cache miss
I2: add  x2, x1, x3     # needs I1
I3: mul  x4, x5, x6     # independent
I4: add  x5, x7, x8     # independent after renaming (WAR on x5 with I3)
I5: sub  x9, x4, x2     # needs I3 and I2
```

<Trace title="Reorder buffer, cycle by cycle" accent="violet" speed={1600} frames={[
  { cells: ["I1", "I2", "I3", "I4", "I5"], marks: { 0: "head" }, note: "Cycle 0: I1 to I5 are the five instructions listed above, all renamed and in the ROB, in program order. Highlighted = executing, solid = complete." },
  { active: [0, 2, 3], note: "Cycle 1: I1 starts its load (miss). I3 and I4 have their inputs and run now, past the stalled I2. An in-order core would be stuck behind I1." },
  { active: [0], done: [2, 3], note: "Cycle 2: I3 and I4 complete. They cannot retire: I1 at the head is not done. I2 and I5 wait for inputs." },
  { active: [0], done: [2, 3], note: "Cycle 3: still waiting on memory. Completed results sit in physical registers, invisible to software." },
  { done: [0, 2, 3], note: "Cycle 4: the load returns. I1 is complete and at the head." },
  { cells: ["I2", "I3", "I4", "I5"], marks: { 0: "head" }, active: [0], done: [1, 2], note: "Cycle 5: I1 retires (x1 becomes official). I2 now has x1 and executes." },
  { cells: ["I5"], marks: { 0: "head" }, active: [0], note: "Cycle 6: I2 completes; I2, I3, I4 retire together in order. I5 has both inputs and executes." },
  { cells: ["I5"], marks: { 0: "head" }, done: [0], note: "Cycle 7: I5 completes and will retire next cycle. Total 7 cycles; in order, I3 and I4 would have run only after I2." },
]} />

The work of I3 and I4 was done while the load was outstanding: the miss latency was **hidden**
behind independent work. This only works if there *is* independent work within reach. The window is
bounded by the ROB and scheduler sizes, so a long chain of dependent misses (walking a linked list)
cannot be hidden however clever the core.

## Misconceptions

- **"Out of order means the program's results can come out in a different order."** Not within one
  thread: retirement is in order, so a single thread always sees program order. What *other cores*
  can observe is a separate question, answered by the [memory model](../memory-ordering/why-reordering-happens.md).
- **"Renaming removes all dependencies."** It removes WAR and WAW. True RAW dependencies remain and
  bound the speed of the program.
- **"A bigger ROB always helps."** It helps only when there is independent work further ahead. It also
  costs area and power, and every structure feeding it must scale too.

## Recall

<Arrange title="Put an instruction's life in an OoO core in order" items={["Fetch along the predicted path", "Rename destination to a fresh physical register", "Wait in the scheduler for inputs", "Execute on a free unit", "Mark complete in the reorder buffer", "Retire from the head in program order"]} />

<Recall
  invariant="Issue in dataflow order, retire in program order. Nothing becomes architectural state until it reaches the ROB head."
  costs={[["WAR / WAW dependency", "removed by renaming"], ["RAW dependency", "remains: bounds speed"], ["Mispredict or fault", "discard every younger ROB entry"], ["Latency hidden", "only as much independent work as fits in the window"]]}
  reachFor="Explaining why one cache miss does not stop a modern core, and why pointer chasing still does."
  trap="Thinking reordering inside one core is visible to the same thread. It is not; it is visible only to other cores, through memory ordering." />

## References

- R. M. Tomasulo, "An Efficient Algorithm for Exploiting Multiple Arithmetic Units", *IBM Journal of Research and Development* 11(1), 1967.
- J. E. Smith and A. R. Pleszkun, "Implementation of Precise Interrupts in Pipelined Processors", ISCA 1985: the reorder buffer.
- Hennessy and Patterson, *Computer Architecture: A Quantitative Approach*, chapter 3: dynamic scheduling, renaming, and hardware speculation.

## Related Pages

- [Speculative Execution and Spectre](./speculative-execution-and-spectre.md): discarded work leaves no trace in registers, but it can in the cache.
- [The Memory Hierarchy](../../memory-hierarchy/the-memory-hierarchy.md): why loads are the long-latency instructions OoO exists to hide.
