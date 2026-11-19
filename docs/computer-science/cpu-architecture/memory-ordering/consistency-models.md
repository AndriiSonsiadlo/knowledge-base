---
id: consistency-models
title: "Consistency Models: SC, x86-TSO and Arm"
sidebar_label: Consistency Models
sidebar_position: 2
tags: [computer-science, cpu-architecture, concurrency, memory-model, tso, arm]
---

# Consistency Models: SC, x86-TSO and Arm

The [previous page](./why-reordering-happens.md) showed one outcome that sequential consistency
forbids and real CPUs produce. To write correct concurrent code you need the full list: which
orderings does the hardware keep, and which can other cores observe broken? That list is the ISA's
**memory consistency model**. It is part of the ISA contract, like the instruction encodings, and it
differs sharply between x86 and Arm. Code that is correct on one can be wrong on the other.

**Prerequisites:** [Why Memory Reordering Happens](./why-reordering-happens.md).

## Four pairs of operations

Every reordering question is about two memory operations by the same core, to different addresses,
and whether another core can see them in the opposite order. There are four kinds of pair:

| Earlier op, later op | SC | x86-64 (TSO) | AArch64 (no barriers, no dependency) |
|---|---|---|---|
| Load, then load | Kept | Kept | May be reordered |
| Load, then store | Kept | Kept | May be reordered |
| Store, then store | Kept | Kept | May be reordered |
| Store, then load | Kept | **May be reordered** | May be reordered |

Sources: Intel SDM Vol. 3A, "Memory Ordering" section (the numbered principles for P6 and later
families); Sewell et al., x86-TSO (CACM 2010); Arm Architecture Reference Manual for A-profile,
chapter B2 "The AArch64 Application Level Memory Model".

## x86-64: total store order

Intel states the rules for a single core as a short list (SDM Vol. 3A, Memory Ordering):

1. Loads are not reordered with other loads.
2. Stores are not reordered with other stores (with listed exceptions: non-temporal and string stores).
3. Stores are not reordered with older loads.
4. Loads may be reordered with older stores to different locations, but not with older stores to
   the same location.
5. Locked instructions (`lock`-prefixed, `xchg` with memory) have a total order and are not
   reordered with any load or store.

Rule 4 is exactly the store buffer. The academic model of these rules, **x86-TSO** (total store
order), describes the hardware as each core having a FIFO store buffer in front of one shared memory.
Because the buffer is FIFO, stores leave in program order, and every core sees all stores in one
agreed order.

## Arm: a weak model with explicit ordering

AArch64 allows all four reorderings by default. Order exists only where the program asks for it:

- **Dependencies.** If a later load's address is computed from an earlier load's value (an address
  dependency), the hardware keeps them in order. Some data and control dependencies also order
  accesses; the Arm ARM lists exactly which.
- **Barriers.** `DMB` orders memory accesses before and after it; variants restrict which kinds
  (`DMB ISHLD` for loads, `DMB ISHST` for stores).
- **Acquire and release instructions.** `LDAR` (load-acquire) and `STLR` (store-release) carry
  ordering on the access itself; the [next page](./fences-and-acquire-release.md) covers them.

Arm's model is still **multi-copy atomic** (since Armv8): once a store is visible to one other core it
is visible to all of them. Older Arm and POWER allowed different cores to see stores in different
orders, which makes reasoning much harder.

## Litmus tests side by side

Three tests capture most practical bugs. **SB** you have seen. **MP** (message passing) is the
publish pattern: write data, then set a flag; the reader checks the flag, then reads the data. **LB**
(load buffering) asks whether a load can see a store that comes later in another core's program.

<Simulator title="Which outcomes can each model produce?" accent="violet" caption="Allowed and forbidden outcomes for plain loads and stores with no barriers and no dependencies, from the x86-TSO paper and the Arm ARM's memory model. x and y start at 0." params={[
  { id: "test", label: "Litmus test", value: "mp", options: [{ value: "sb", label: "SB: store buffering" }, { value: "mp", label: "MP: message passing" }, { value: "lb", label: "LB: load buffering" }] },
  { id: "model", label: "Model", value: "arm", options: [{ value: "sc", label: "Sequential consistency" }, { value: "tso", label: "x86-64 (TSO)" }, { value: "arm", label: "AArch64" }] },
]}>
  {({ test, model }) => {
    const T = {
      sb: { c0: ["x = 1", "r1 = y"], c1: ["y = 1", "r2 = x"], out: "r1 = 0, r2 = 0", why: { sc: "One store comes first in the single order, so the other core's load sees it.", tso: "Each load passes its core's buffered store (rule 4).", arm: "Store-load reordering is permitted." }, ok: { sc: false, tso: true, arm: true } },
      mp: { c0: ["data = 1", "flag = 1"], c1: ["r1 = flag", "r2 = data"], out: "r1 = 1, r2 = 0", why: { sc: "Seeing flag = 1 means data = 1 already happened.", tso: "Stores stay in order (FIFO buffer) and loads stay in order.", arm: "The two stores, or the two loads, may be reordered. The reader sees the flag but stale data." }, ok: { sc: false, tso: false, arm: true } },
      lb: { c0: ["r1 = x", "y = 1"], c1: ["r2 = y", "x = 1"], out: "r1 = 1, r2 = 1", why: { sc: "Each load comes before its core's store, so both cannot see the other's store.", tso: "A store is never reordered before an older load.", arm: "Permitted by the architecture: a load may be reordered after a later store. Rarely or never observed on current implementations, so do not expect to reproduce it the way SB reproduces." }, ok: { sc: false, tso: false, arm: true } },
    }[test];
    return (
      <div>
        <div style={{ overflowX: "auto" }}><table style={{ fontSize: "0.9rem", display: "table", width: "100%" }}>
          <thead><tr><th>Core 0</th><th>Core 1</th></tr></thead>
          <tbody>{[0, 1].map((i) => <tr key={i}><td><code>{T.c0[i]}</code></td><td><code>{T.c1[i]}</code></td></tr>)}</tbody>
        </table></div>
        <p style={{ margin: "0.75rem 0 0.25rem" }}>Outcome in question: <code style={{ whiteSpace: "nowrap" }}>{T.out}</code></p>
        <p style={{ margin: 0 }}><strong>{T.ok[model] ? "Allowed." : "Forbidden."}</strong> {T.why[model]}</p>
      </div>
    );
  }}
</Simulator>

The MP row is the one that bites ported code. The x86 version of "write data, set flag" works with
plain stores and loads; on AArch64 the reader can see `flag = 1` and still read the old `data`.

## Worked example: the publish bug on Arm

```c title="publish.c (fragment)"
struct msg { int payload; };
struct msg m;
int ready;                              /* plain int: the bug */

void producer(void) { m.payload = 42; ready = 1; }
int  consumer(void) { while (!ready) { } return m.payload; }
```

<Walkthrough title="How consumer() returns 0 on a weakly ordered core" accent="violet" caption="Even ignoring the compiler (which the previous page showed can break this loop on its own), the hardware can reorder it.">
  <Step title="Producer issues both stores">

`m.payload = 42` misses in the cache (another core holds the line). `ready = 1` hits. On AArch64 the
second store may become visible <StepChange>first</StepChange>; nothing orders them.

  </Step>
  <Step title="Consumer sees ready = 1">

The loop exits. On x86 that would imply `payload` is visible too (stores stay in order). On Arm it
implies <StepChange>nothing</StepChange> about `payload`.

  </Step>
  <Step title="Consumer reads payload">

The load of `m.payload` may even have been performed early, before the loop's last load of `ready`.
It returns <StepChange>0</StepChange>.

  </Step>
  <Step title="The fix">

Make `ready` an atomic and use a release store in the producer and an acquire load in the consumer.
That orders the payload store before the flag store, and the flag load before the payload load, on
every architecture. The [next page](./fences-and-acquire-release.md) shows the instructions this
compiles to.

  </Step>
</Walkthrough>

## Misconceptions

- **"x86 is sequentially consistent."** It is close but not equal: SB still fails. Dekker's and
  Peterson's algorithms need a fence on x86.
- **"Weak means the hardware is buggy or random."** It is precisely specified; it just promises less,
  which lets the core reorder more freely.
- **"If it passes tests on x86, it is portable."** x86 hides MP and LB bugs that AArch64 exposes.
  Test on the weakest target you ship, and reason from the model rather than from tests.

## Recall

<Arrange title="Match each litmus outcome to where it can occur" slots={["SB: r1 = 0, r2 = 0", "MP: flag seen, stale data", "LB: both loads see the later stores"]} items={["Allowed on TSO and AArch64", "Forbidden on TSO; allowed on AArch64 (stores or loads reordered)", "Forbidden on TSO; allowed by the AArch64 architecture (load reordered after a later store)"]} />

<Recall
  invariant="x86-TSO keeps every order except store-then-load. AArch64 keeps none by default; dependencies, barriers and acquire/release add order back."
  costs={[["x86 store, then load (other address)", "may be reordered"], ["x86 any other pair", "kept"], ["AArch64 any pair, no dependency", "may be reordered"]]}
  reachFor="Porting lock-free or flag-based code from x86 to Arm servers or Apple Silicon."
  trap="Relying on x86's ordered stores for a publish flag. It is free on x86 and silently wrong on Arm." />

## References

- Intel SDM Vol. 3A, chapter "Multiple-Processor Management", section "Memory Ordering": principles for P6 and later processors, and the worked litmus examples.
- P. Sewell et al., ["x86-TSO: A Rigorous and Usable Programmer's Model for x86 Multiprocessors"](https://www.cl.cam.ac.uk/~pes20/weakmemory/cacm.pdf), CACM 2010.
- Arm, [Arm Architecture Reference Manual for A-profile architecture](https://developer.arm.com/documentation/ddi0487/latest), chapter B2: the AArch64 memory model, barriers, dependencies, multi-copy atomicity.
- C. Pulte, S. Flur, W. Deacon, J. French, S. Sarkar, P. Sewell, "Simplifying ARM Concurrency: Multicopy-atomic Axiomatic and Operational Models for ARMv8", POPL 2018.

## Related Pages

- [Fences and Acquire/Release](./fences-and-acquire-release.md): the tools that turn the forbidden-on-SC outcomes off.
- [Cache Coherence and MESI](../../memory-hierarchy/cache-coherence-and-mesi.md): coherence orders writes to one address; the consistency model is about different addresses.
