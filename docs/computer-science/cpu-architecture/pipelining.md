---
id: pipelining
title: Pipelining
sidebar_label: Pipelining
sidebar_position: 4
tags: [computer-science, cpu, pipelining, hazards]
---

# Pipelining

In the [fetch-decode-execute cycle](./fetch-decode-execute-cycle.md), each stage is separate
hardware. If the CPU finishes one instruction completely before starting the next, the fetch
hardware sits idle while the ALU works, and the ALU sits idle while the next instruction is
fetched. **Pipelining** keeps every stage busy by starting the next instruction as soon as the
previous one moves on, like an assembly line. It is the reason a core can finish close to one
instruction per clock cycle, and its failure cases (hazards) explain why some code is slower than
other code of the same length.

**Prerequisites:** [The Fetch-Decode-Execute Cycle](./fetch-decode-execute-cycle.md).

## The assembly-line picture

This page uses the classic five-stage teaching pipeline from Patterson and Hennessy:

| Stage | Short | Work |
|---|---|---|
| Instruction fetch | IF | Read the instruction at the PC |
| Instruction decode | ID | Decode, read source registers |
| Execute | EX | ALU operation or address calculation |
| Memory access | MEM | Load or store data (loads and stores only) |
| Write-back | WB | Write the result into the register file |

Between stages sit **pipeline registers** that hold each instruction's partial state, so every stage
can work on a different instruction in the same clock cycle.

<Simulator title="Pipelined vs non-pipelined time" caption="Ideal model: every stage takes one cycle and there are no hazards. Non-pipelined: N times k cycles. Pipelined: k cycles to fill, then one instruction finishes per cycle, k + N - 1 in total." params={[
  { id: "k", label: "Pipeline stages (k)", min: 1, max: 20, value: 5 },
  { id: "n", label: "Instructions (N)", min: 1, max: 100, value: 10 },
]}>
  {({ k, n }) => {
    const seq = n * k;
    const pipe = k + n - 1;
    return <SimBars items={[
      { label: "Non-pipelined", value: seq, max: 2000, format: (v) => `${v} cycles` },
      { label: "Pipelined", value: pipe, max: 2000, highlight: true, format: (v) => `${v} cycles` },
      { label: "Speedup", value: seq / pipe, max: 20, format: (v) => `${v.toFixed(2)}x` },
    ]} />;
  }}
</Simulator>

Try N = 1: pipelining gives no speedup at all, because a single instruction still passes through all
k stages. Then raise N: the speedup approaches k. Pipelining improves **throughput** (instructions
finished per cycle), not **latency** (the time one instruction takes). In real hardware the pipeline
registers add a little delay to each stage, so one instruction's latency gets slightly worse.

## Hazards: when the next slot cannot be used

A **hazard** is a reason the next instruction cannot enter its stage on the next cycle. The pipeline
then inserts a **stall** (also called a **bubble**): a slot that does no work.

| Hazard | Cause | Main fix |
|---|---|---|
| **Structural** | Two instructions need the same hardware in the same cycle | Duplicate it (separate instruction and data caches) |
| **Data** | An instruction needs a result an earlier one has not written yet | Forwarding, plus a stall when forwarding is too late |
| **Control** | The next PC is unknown until a branch resolves | Branch prediction |

### Data hazards and forwarding

Consider:

```text
add  x1, x2, x3     # x1 = x2 + x3
sub  x4, x1, x5     # needs x1
```

`add` computes `x1` at the end of its EX stage but only writes it to the register file in WB, three
cycles later. `sub` wants to read `x1` in ID one cycle after `add` entered it. Without help, `sub`
must wait. **Forwarding** (or **bypassing**) adds wires that route the ALU output straight back to
the ALU input for the next instruction, so the value is used before it has been written back.

Forwarding cannot help in one case: a **load-use** hazard. A load gets its value only at the end of
MEM, one stage later than an ALU result, so the instruction right after it must wait one cycle even
with forwarding.

Set the options below and read the pipeline chart: rows are instructions, columns are clock cycles,
`--` is a stall.

<Simulator title="Pipeline chart with hazards" accent="amber" caption="Five-stage pipeline as in Patterson and Hennessy, chapter 4: the register file is written in the first half of a cycle and read in the second, and without forwarding a dependent instruction waits in ID until the producer's WB." params={[
  { id: "first", label: "First instruction", value: "alu", options: [{ value: "alu", label: "add x1, x2, x3 (ALU)" }, { value: "load", label: "ld x1, 0(x2) (load)" }] },
  { id: "dep", label: "Second instruction", value: "dep", options: [{ value: "dep", label: "sub x4, x1, x5 (uses x1)" }, { value: "indep", label: "sub x4, x6, x5 (independent)" }] },
  { id: "fwd", label: "Forwarding", value: "on", options: [{ value: "on", label: "On" }, { value: "off", label: "Off" }] },
]}>
  {({ first, dep, fwd }) => {
    const stalls = dep === "indep" ? 0 : fwd === "off" ? 2 : first === "load" ? 1 : 0;
    const names = [first === "alu" ? "add x1, x2, x3" : "ld x1, 0(x2)", dep === "dep" ? "sub x4, x1, x5" : "sub x4, x6, x5", "or x7, x8, x9"];
    const st = ["IF", "ID", "EX", "MEM", "WB"];
    const pad = (k) => Array(k).fill("");
    const shifted = [
      [...st],
      [...pad(1), "IF", ...Array(stalls).fill("--"), "ID", "EX", "MEM", "WB"],
      [...pad(2 + stalls), ...st],
    ];
    const total = Math.max(...shifted.map((r) => r.length));
    return (
      <div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ fontSize: "0.8rem", textAlign: "center" }}>
            <thead><tr><th style={{ textAlign: "left" }}>Instruction</th>{Array.from({ length: total }, (_, c) => <th key={c}>{c + 1}</th>)}</tr></thead>
            <tbody>
              {shifted.map((r, i) => (
                <tr key={names[i]}><td style={{ textAlign: "left", whiteSpace: "nowrap" }}><code style={{ whiteSpace: "nowrap" }}>{names[i]}</code></td>
                  {Array.from({ length: total }, (_, c) => <td key={c} style={{ fontWeight: r[c] === "--" ? 700 : 400 }}>{r[c] || ""}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <SimBars items={[
          { label: "Stall cycles", value: stalls, max: 3, highlight: stalls > 0 },
          { label: "Total cycles", value: total, max: 12 },
        ]} />
      </div>
    );
  }}
</Simulator>

What the chart shows:

- **Independent instructions:** no stalls; one instruction finishes per cycle once the pipe is full.
- **ALU result, forwarding on:** no stalls. The EX output of `add` feeds the EX input of `sub` in the
  next cycle.
- **Load result, forwarding on:** one stall. The loaded value exists only after MEM.
- **Forwarding off:** two stalls. `sub` must wait in ID until `add` writes `x1` in WB.

A compiler can hide the load-use stall by moving an independent instruction between the load and its
user (**instruction scheduling**). Out-of-order cores do the same reordering in hardware.

### Control hazards

A conditional branch decides the next PC only when it executes. If the pipeline waited, every branch
would cost the cycles between fetch and resolution. Instead the core **predicts** the outcome,
fetches down the predicted path, and, if the guess was wrong, discards (**flushes**) the wrongly
fetched instructions. The deeper the pipeline, the more work a wrong guess throws away.
[Branch prediction](./superscalar-and-out-of-order/branch-prediction.md) has its own page.

## Worked example: a dependency chain in C

```c title="sum.c"
#include <stdio.h>

long sum1(const long *a, long n) {
    long s = 0;
    for (long i = 0; i < n; ++i) s += a[i];      /* each add needs the previous s */
    return s;
}

long sum4(const long *a, long n) {
    long s0 = 0, s1 = 0, s2 = 0, s3 = 0;          /* four independent chains */
    long i = 0;
    for (; i + 3 < n; i += 4) {
        s0 += a[i]; s1 += a[i + 1]; s2 += a[i + 2]; s3 += a[i + 3];
    }
    for (; i < n; ++i) s0 += a[i];               /* leftover elements */
    return s0 + s1 + s2 + s3;
}

int main(void) {
    long a[10] = {1, 2, 3, 4, 5, 6, 7, 8, 9, 10};
    printf("%ld %ld\n", sum1(a, 10), sum4(a, 10));  /* prints 55 55 */
    return 0;
}
```

In `sum1`, every addition into `s` depends on the one before: a single **dependency chain**, so the
adds cannot overlap no matter how many execution units exist. `sum4` gives the hardware four
independent chains that can be in flight together. At `-O2` a compiler may do this itself (it may
vectorize integer sums), so measure your own code rather than assuming either version wins.

## Misconceptions

- **"Pipelining makes each instruction faster."** It makes the stream faster. One instruction's
  latency stays the same or grows slightly.
- **"A deeper pipeline is always better."** More stages allow a faster clock, but each misprediction
  flushes more work and each stage adds register overhead. Designers trade these against each other.
- **"Hazards are a compiler bug."** They are a property of the code's dependencies. Hardware
  (forwarding, prediction, reordering) and compilers (scheduling) reduce their cost; neither removes
  a true dependency.

## Recall

<Arrange title="Match each hazard to its main fix" slots={["Structural", "Data (ALU result)", "Data (load-use)", "Control"]} items={["Duplicate the hardware", "Forwarding, no stall", "Forwarding plus one stall", "Branch prediction"]} />

<Recall
  invariant="Each stage works on a different instruction every cycle. Throughput approaches one per cycle; one instruction's latency does not improve."
  costs={[["N instructions, k stages, no hazards", "k + N - 1 cycles"], ["ALU-to-ALU dependency, forwarding", "0 stalls (5-stage)"], ["Load-use, forwarding", "1 stall (5-stage)"], ["No forwarding", "2 stalls (5-stage)"]]}
  reachFor="Explaining why a dependent chain of operations is slow, and why splitting it into independent chains helps."
  trap="Expecting forwarding to remove every data stall: a load's value is ready only after MEM, so the next instruction still waits one cycle." />

## References

- Patterson and Hennessy, *Computer Organization and Design*, RISC-V edition, chapter 4: the five-stage pipeline, forwarding, load-use stall, and branch hazards.
- Hennessy and Patterson, *Computer Architecture: A Quantitative Approach*, appendix C: pipelining basics and pipeline depth trade-offs.
- Computerphile, [CPU Pipeline](https://www.youtube.com/watch?v=BVNx3wtJ9vs): Matt Godbolt on pipelining and hazards.

## Related Pages

- [Superscalar Issue](./superscalar-and-out-of-order/superscalar-issue.md): more than one instruction per stage, and reordering to hide stalls.
- [The Memory Hierarchy](../memory-hierarchy/the-memory-hierarchy.md): a cache miss stalls a load far longer than any pipeline hazard.
