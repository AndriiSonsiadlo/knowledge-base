---
id: mapping-and-associativity
title: Mapping and Associativity
sidebar_label: Mapping and Associativity
sidebar_position: 2
tags: [computer-science, memory, cache, associativity]
---

# Mapping and Associativity

A cache with room for 512 lines cannot search all 512 on every load and still answer in 4 cycles. So
each memory address is allowed to live in only a few places, chosen by bits of the address itself.
How many places is the cache's **associativity**. It decides how fast a lookup is and how often two
unrelated addresses fight over the same slot. This page shows how an address is cut into tag, index
and offset, and what changes between direct-mapped, set-associative and fully associative caches.

**Prerequisites:** [Cache Lines and Locality](./cache-lines-and-locality.md) (lines and offsets),
[Binary and hexadecimal](../../data-representation/basics.md) (reading address bits).

## The problem: finding a line fast

A lookup must answer "is this line here, and where?" within a few cycles. Comparing the address
against every stored line in parallel needs one comparator per line, which costs area and power and
grows with cache size. Comparing against exactly one candidate is cheap but forces collisions. Real
caches sit in between.

## The mental model: sets of ways

The cache is a table of **sets**; each set has a fixed number of slots called **ways**. An address
picks one set with some of its bits, and its line may sit in any way of that set. A lookup reads all
ways of one set at once and compares their stored tags.

| Organization | Ways per set | Sets | Where a line may go |
|---|---|---|---|
| **Direct-mapped** | 1 | all lines | exactly one slot |
| **N-way set-associative** | N | lines / N | any of N slots in one set |
| **Fully associative** | all lines | 1 | anywhere |

## Splitting an address into tag, index and offset

For a cache of `C` bytes with `B`-byte lines and `N` ways:

1. **Offset** = low $\log_2 B$ bits: the byte within the line.
2. **Index** = next $\log_2 S$ bits, where $S = C / (B \cdot N)$ sets: which set to look in.
3. **Tag** = all remaining high bits: stored with the line and compared to tell apart the many
   addresses that share a set.

The i7-6700 L1 data cache (32 KB, 64-byte lines, 8-way, per 7-cpu.com) has
$32768 / (64 \cdot 8) = 64$ sets, so 6 offset bits, 6 index bits, and the rest is tag. Set the
parameters and type an address to see the split.

<Simulator title="Address split" accent="blue" caption="Offset = log2(line size) bits, index = log2(sets) bits with sets = size / (line size x ways), tag = the remaining bits of a 32-bit address. Address read as hexadecimal." params={[
  { id: "addr", label: "Address (hex)", kind: "text", value: "0x7ffe1a2c" },
  { id: "kb", label: "Cache size", value: 32, options: [{ value: 4, label: "4 KB" }, { value: 32, label: "32 KB" }, { value: 256, label: "256 KB" }] },
  { id: "line", label: "Line size", value: 64, options: [{ value: 32, label: "32 B" }, { value: 64, label: "64 B" }, { value: 128, label: "128 B" }] },
  { id: "ways", label: "Ways", value: 8, options: [{ value: 1, label: "1 (direct-mapped)" }, { value: 2, label: "2" }, { value: 4, label: "4" }, { value: 8, label: "8" }, { value: 16, label: "16" }] },
]}>
  {({ addr, kb, line, ways }) => {
    const clean = addr.trim().replace(/^0x/i, "");
    const ok = /^[0-9a-f]{1,8}$/i.test(clean);
    const a = ok ? parseInt(clean, 16) >>> 0 : 0;
    const sets = (kb * 1024) / (line * ways);
    const ob = Math.log2(line);
    const ib = Math.log2(sets);
    const tb = 32 - ob - ib;
    const off = a & (line - 1);
    const idx = (a >>> ob) & (sets - 1);
    const tag = ib + ob >= 32 ? 0 : a >>> (ob + ib);
    const hx = (v) => `0x${v.toString(16)}`;
    return (
      <div>
        {!ok && <p className="kb-sim__note">Type up to 8 hex digits, e.g. 0x7ffe1a2c.</p>}
        <SimBits value={a} width={32} fields={[{ label: `tag ${tb}`, bits: tb }, { label: `index ${ib}`, bits: ib }, { label: `offset ${ob}`, bits: ob }]} />
        <p className="kb-sim__big">tag {hx(tag)} | set {idx} of {sets} | byte {off}</p>
        <p className="kb-sim__note">{sets} sets x {ways} ways x {line} B = {kb} KB</p>
      </div>
    );
  }}
</Simulator>

Raise the associativity with the size fixed: the index shrinks by one bit for every doubling of ways,
and the tag grows. At full associativity there is one set and no index at all.

## Worked example: two arrays that collide

Run a loop that alternates between two addresses whose distance is a multiple of the cache's
"set span" (sets times line size). Both map to the same set. In a direct-mapped cache each access
evicts the other: every access misses. With two ways they coexist. The simulator below runs a tiny
cache of 8 lines of 16 bytes (128 bytes total) with least-recently-used replacement inside each set,
on a chosen access pattern.

<Simulator title="Tiny cache: 8 lines of 16 bytes, LRU" accent="amber" caption="Each access is classified as a hit or a miss in a 128-byte cache with LRU replacement within each set. Addresses are decimal byte addresses. Cold misses count as misses." params={[
  { id: "ways", label: "Ways", value: 1, options: [{ value: 1, label: "1 (direct-mapped, 8 sets)" }, { value: 2, label: "2 (4 sets)" }, { value: 4, label: "4 (2 sets)" }, { value: 8, label: "8 (fully associative)" }] },
  { id: "pat", label: "Access pattern", value: "ping", options: [{ value: "ping", label: "0, 128, 0, 128, ... (same set)" }, { value: "seq", label: "0, 4, 8, ... 124 (sequential)" }, { value: "three", label: "0, 128, 256, repeated" }, { value: "big", label: "0, 16, ... 144 twice (10 lines)" }] },
]}>
  {({ ways, pat }) => {
    const L = 16;
    const S = 8 / ways;
    const pats = {
      ping: [0, 128, 0, 128, 0, 128, 0, 128],
      seq: Array.from({ length: 32 }, (_, i) => i * 4),
      three: [0, 128, 256, 0, 128, 256, 0, 128, 256],
      big: [...Array.from({ length: 10 }, (_, i) => i * 16), ...Array.from({ length: 10 }, (_, i) => i * 16)],
    };
    const seq = pats[pat];
    const sets = Array.from({ length: S }, () => []);
    const log = seq.map((a) => {
      const lineNo = Math.floor(a / L);
      const set = lineNo % S;
      const tag = Math.floor(lineNo / S);
      const s = sets[set];
      const k = s.indexOf(tag);
      const hit = k >= 0;
      if (hit) s.splice(k, 1);
      else if (s.length === ways) s.shift();
      s.push(tag);
      return { a, set, hit };
    });
    const hits = log.filter((e) => e.hit).length;
    return (
      <div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.25rem", fontSize: "0.75rem", marginBottom: "0.5rem" }}>
          {log.map((e, i) => (
            <span key={i} title={`set ${e.set}`} style={{ padding: "0.1rem 0.35rem", borderRadius: 4, border: "1px solid var(--kb-dg-stroke)", background: e.hit ? "var(--kb-dg-card)" : "transparent", fontWeight: e.hit ? 400 : 700 }}>
              {e.a}:{e.hit ? "hit" : "miss"}
            </span>
          ))}
        </div>
        <SimBars items={[
          { label: "Hits", value: hits, max: seq.length, highlight: true },
          { label: "Misses", value: seq.length - hits, max: seq.length },
        ]} />
        <p className="kb-sim__note">Final contents, tags per set (LRU first): {sets.map((s, i) => `set ${i}: [${s.join(", ")}]`).join("  ")}</p>
      </div>
    );
  }}
</Simulator>

What to try:

- **Ping-pong, 1 way:** addresses 0 and 128 are 8 lines apart, so both map to set 0 and every access
  misses. With 2 ways, only the first two miss.
- **Three addresses in one set:** 2 ways is still not enough with LRU (each access evicts the one
  needed next); 4 ways holds all three.
- **Sequential:** associativity does not matter; each line misses once and serves 3 more loads.
- **Ten lines, twice:** the cache holds 8 lines, so even fully associative LRU misses every time on
  the second pass. More ways cannot fix a working set larger than the cache; the
  [miss classification](./misses-and-write-policies.md) names this a capacity miss.

## Misconceptions

- **"Higher associativity is always better."** Each extra way is another tag comparator read on every
  access, which costs energy and can lengthen the hit time. Designers pick the smallest associativity
  whose conflict misses are acceptable.
- **"Fully associative caches are not used."** They are used where the structure is small: many
  [TLBs](../tlb-and-address-translation-hardware.md) are fully or highly associative.
- **"Power-of-two strides are harmless."** A stride equal to the set span (sets times line size, 4 KB
  for the i7-6700 L1) puts every access in one set; padding a row of a matrix by one line spreads them
  out.

## Recall

<Arrange title="i7-6700 L1d: 32 KB, 64-byte lines, 8 ways. Match each quantity to its value" slots={["Sets", "Offset bits", "Tag bits of a 32-bit address", "Lines in the cache"]} items={["64", "6", "20", "512"]} />

<Recall
  invariant="An address picks a set with its index bits; its line may live in any way of that set, and the tag says which line a way holds."
  costs={[["Lookup", "read N ways of one set, compare N tags"], ["sets", "size / (line size x ways)"]]}
  reachFor="Explaining slowdowns at power-of-two strides and sizes: compute which set each address maps to."
  trap="Adding ways to fix a working set bigger than the cache: those are capacity misses, not conflict misses." />

## References

- Patterson and Hennessy, *Computer Organization and Design*, RISC-V ed., chapter 5: direct-mapped and set-associative placement, tag/index/offset.
- Hennessy and Patterson, *Computer Architecture: A Quantitative Approach*, 6th ed., appendix B: associativity trade-offs.
- 7-cpu.com, [Intel Skylake](https://www.7-cpu.com/cpu/Skylake.html): i7-6700 cache geometry.

## Related Pages

- [Misses and Write Policies](./misses-and-write-policies.md): the three kinds of miss, replacement, and writes.
- [The TLB](../tlb-and-address-translation-hardware.md): a translation cache with the same set structure.
