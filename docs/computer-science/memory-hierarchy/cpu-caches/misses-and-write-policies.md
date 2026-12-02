---
id: misses-and-write-policies
title: Misses, Replacement and Write Policies
sidebar_label: Misses and Write Policies
sidebar_position: 3
tags: [computer-science, memory, cache, write-back]
---

# Misses, Replacement and Write Policies

A cache is full almost all the time, so every miss forces a decision: which line to throw out. Every
write forces another: update memory now, or later. These two policies, plus knowing *why* a miss
happened, are what turn "the program is slow" into a fix. This page classifies misses into three
kinds, shows how replacement chooses a victim, and traces write-through and write-back caches.

**Prerequisites:** [Mapping and Associativity](./mapping-and-associativity.md) (sets, ways, tags).

## The problem: a miss has a cause, and the fix depends on it

Doubling the cache, adding ways, and reordering a loop each fix a different kind of miss. Applying
the wrong one costs silicon or effort and changes nothing. Mark Hill's **3C model** (in Hennessy and
Patterson, appendix B) sorts every miss by cause.

## The three Cs

| Kind | Cause | It would still miss in... | Typical fix |
|---|---|---|---|
| **Compulsory** (cold) | First access to the line ever | an infinite cache | Prefetching, larger lines |
| **Capacity** | The working set is larger than the cache | a fully associative cache of the same size | Smaller working set (blocking/tiling), bigger cache |
| **Conflict** | Too many live lines map to one set | only this cache, not a fully associative one of the same size | More ways, padding, changing strides |

The definitions are counterfactual: a miss is a conflict miss exactly when a fully associative cache
of the same size would have hit. A fourth C, **coherence** misses, appears on multicore chips when
another core invalidates the line; [Cache Coherence and MESI](../cache-coherence-and-mesi.md) covers
them.

## Replacement: choosing the victim

When a set is full, the cache evicts one of its ways:

- **LRU** (least recently used) evicts the way untouched for longest. It is exact for 2 ways and
  expensive to track for many, so hardware uses approximations (**pseudo-LRU**, often a small binary
  tree of bits per set).
- **FIFO** evicts the oldest fill regardless of use.
- **Random** evicts any way; it is cheap and has no pathological pattern.

Vendors do not fully document their policies; Intel's optimization manual describes behaviour, not
the algorithm. Treat "LRU" in examples as the textbook model.

The simulator compares LRU and FIFO on a fully associative cache of 3 lines. Each letter is one line.

<Simulator title="LRU versus FIFO, 3 lines" accent="violet" caption="Fully associative, 3 lines, so every miss is compulsory or capacity. Letters are line addresses. The victim is the least recently used line (LRU) or the earliest filled line (FIFO)." params={[
  { id: "pol", label: "Policy", value: "lru", options: [{ value: "lru", label: "LRU" }, { value: "fifo", label: "FIFO" }] },
  { id: "pat", label: "Access sequence", value: "a", options: [{ value: "a", label: "A B C A D A B" }, { value: "b", label: "A B C D A B C D" }, { value: "c", label: "A B A C A D A B" }] },
]}>
  {({ pol, pat }) => {
    const seqs = { a: "ABCADAB", b: "ABCDABCD", c: "ABACADAB" };
    const q = [];
    const rows = [...seqs[pat]].map((x) => {
      const k = q.indexOf(x);
      const hit = k >= 0;
      let out = "";
      if (hit) { if (pol === "lru") { q.splice(k, 1); q.push(x); } }
      else { if (q.length === 3) out = q.shift(); q.push(x); }
      return { x, hit, out, now: q.join(" ") };
    });
    const hits = rows.filter((r) => r.hit).length;
    return (
      <div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ fontSize: "0.8rem" }}>
            <thead><tr><th>Access</th><th>Result</th><th>Evicted</th><th>Contents (next victim first)</th></tr></thead>
            <tbody>{rows.map((r, i) => <tr key={i}><td>{r.x}</td><td style={{ fontWeight: r.hit ? 400 : 700 }}>{r.hit ? "hit" : "miss"}</td><td>{r.out || "-"}</td><td><code>{r.now}</code></td></tr>)}</tbody>
          </table>
        </div>
        <SimBars items={[{ label: "Hits", value: hits, max: rows.length, highlight: true }, { label: "Misses", value: rows.length - hits, max: rows.length }]} />
      </div>
    );
  }}
</Simulator>

On `A B C A D A B`, LRU keeps the frequently used `A` and wins. On `A B C D A B C D`, a loop one line
larger than the cache, both policies miss every time: LRU always evicts exactly the line needed next.
That is the classic case where random replacement does better than LRU.

## Write policies

A store has to put the new value somewhere. Two decisions:

| On a write hit | Behaviour | Cost |
|---|---|---|
| **Write-through** | Update the line and send the write to the next level now | Traffic on every store; next level always current |
| **Write-back** | Update only the line and set its **dirty** bit; write the line down when it is evicted | One write per eviction of a dirty line, however many stores hit it |

| On a write miss | Behaviour |
|---|---|
| **Write-allocate** | Fetch the line into the cache, then write it (pairs with write-back) |
| **No-write-allocate** | Send the write to the next level, do not fill the line (pairs with write-through) |

The data caches of current x86-64 cores are write-back and write-allocate for normal memory (Intel
SDM Vol. 3A, chapter 12, "write-back" memory type). Write-through survives where a simple next level
must always be current, such as some small embedded caches.

## Worked example: ten stores to one line, then an eviction

<Walkthrough title="Write-back versus write-through" accent="amber" caption="One 64-byte line, ten stores to x, then the line is evicted. Counts are writes sent to the next level.">
  <Step title="The first store misses">

Store `x = 1`. The line is not cached. With write-allocate the cache fetches the line, then writes
into it. Write-back: line is <StepChange>dirty</StepChange>, 0 writes sent down. Write-through: 1
write sent down.

  </Step>
  <Step title="Nine more stores hit">

Stores `x = 2` to `x = 10` all hit. Write-back: the line stays dirty, still
<StepChange>0 writes</StepChange> sent down. Write-through: <StepChange>10 writes</StepChange> sent
down in total.

  </Step>
  <Step title="The line is evicted">

A miss elsewhere picks this line as the victim. Write-back: the dirty line is written down once,
<StepChange>1 write</StepChange> of 64 bytes in total. Write-through: the line is clean, it is simply
dropped; 10 writes in total.

  </Step>
</Walkthrough>

Write-back turned ten stores into one line write. The cost is that, until the eviction, memory holds
a stale value: a device reading memory by DMA, or a power failure, sees the old data. That is why
drivers flush caches before DMA on non-coherent systems and why persistent-memory code needs explicit
flush instructions.

## Misconceptions

- **"All misses are fixed by a bigger cache."** Compulsory misses are not; conflict misses are usually
  cheaper to fix with padding or a different stride.
- **"LRU is optimal."** The optimal policy (Belady's MIN) evicts the line used furthest in the
  future, which needs knowledge of the future. LRU can be the worst choice for a cyclic loop just
  larger than the cache.
- **"Write-back caches lose data on every crash."** Data lost from a CPU cache was not yet in DRAM
  either, and DRAM is volatile too. The ordering only matters for devices and persistent memory.
- **"A store waits for the cache."** Stores go into the core's store buffer first; see
  [Why Memory Reordering Happens](../../cpu-architecture/memory-ordering/why-reordering-happens.md).

## Recall

<Arrange title="Match each miss to its kind" slots={["First touch of a line", "Loop over 10 lines in an 8-line fully associative cache", "Two lines alternating in one set of a direct-mapped cache", "Another core wrote the line"]} items={["Compulsory", "Capacity", "Conflict", "Coherence"]} />

<Recall
  invariant="Compulsory misses happen in any cache, capacity misses in any cache of this size, conflict misses only because of the mapping."
  costs={[["Write-through, n stores to a line", "n writes down"], ["Write-back, n stores to a line", "1 line write on eviction"]]}
  reachFor="Diagnosing a cache-bound loop: decide which C the misses are before changing size, ways or layout."
  trap="Assuming LRU always helps: a cyclic access over one line more than the cache misses on every access." />

## References

- Hennessy and Patterson, *Computer Architecture: A Quantitative Approach*, 6th ed., appendix B: the 3C model, replacement, write policies.
- Patterson and Hennessy, *Computer Organization and Design*, RISC-V ed., chapter 5: write-through and write-back, the three Cs.
- Intel 64 and IA-32 Architectures Software Developer's Manual, Vol. 3A, chapter 12 "Memory Cache Control": memory types and write-back caching.

## Related Pages

- [Cache Coherence and MESI](../cache-coherence-and-mesi.md): the dirty-line ownership that write-back makes necessary on multicore chips.
- [RAM Fundamentals](../ram-fundamentals.md): what a line fill costs at the DRAM end.
