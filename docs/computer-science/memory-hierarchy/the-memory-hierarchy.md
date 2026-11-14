---
id: the-memory-hierarchy
title: The Memory Hierarchy
sidebar_label: The Memory Hierarchy
sidebar_position: 1
tags: [computer-science, memory, ram, cache, virtual-memory]
---

# The Memory Hierarchy


No single memory technology is simultaneously fast, large, and cheap. Computers instead use a
**hierarchy**: a small amount of extremely fast memory (registers, caches) backed by progressively
larger, slower, cheaper tiers (RAM, then disk). Programs benefit from this transparently because most
real workloads exhibit **locality of reference** — they tend to reuse recently accessed data (temporal
locality) and access nearby addresses (spatial locality) — which lets small, fast caches absorb most
memory traffic.

## Core Concepts

<Figure src="/img/cs/memory-hierarchy/memory-hierarchy.png"
        alt="A pyramid of memory tiers: processor registers at the narrow top, then cache, RAM, flash, hard drives, and tape backup at the wide base"
        caption="The shape is the argument: capacity grows downward, speed and cost-per-bit grow upward. Nobody chose this — it is what you get when fast storage is expensive."
        source="Wikimedia Commons" href="https://commons.wikimedia.org/wiki/File:ComputerMemoryHierarchy.svg"
        license="Public domain" />

The pyramid also splits along a second line the drawing marks as *power on* versus *power off*:
everything from RAM upward loses its contents when the machine loses power, and everything below it
survives. That boundary is why [filesystems](../storage/filesystems-basics.md) and database
[durability](../databases/transactions-and-acid.md) are hard problems rather than bookkeeping.

| Tier | Approx. size | Approx. latency | Volatile? |
|---|---|---|---|
| CPU registers | Bytes | < 1 cycle | Yes |
| L1/L2/L3 cache | KB-MB | 4-40 cycles | Yes |
| DRAM (RAM) | GB | ~100-300 cycles | Yes |
| SSD/NVMe | GB-TB | ~10,000-100,000 cycles | No |
| HDD | TB | ~10,000,000+ cycles | No |

Each tier down is roughly 10-1000x larger and slower than the one above it — the difference between
an L1 cache hit and a disk access is comparable to the difference between one second and several
weeks.

## Why It Matters

- **[CPU & Processor Architecture](/knowledge-base/docs/computer-science/cpu-architecture)**: a pipeline stall waiting on a
  cache miss is one of the most common real-world causes of "CPU-bound but slow" code.
- **[Multicore & Parallelism](../cpu-architecture/multicore-and-parallelism.md)**: cache coherence and
  false sharing are memory-hierarchy problems that directly limit multicore scaling.
- **[Storage](/knowledge-base/docs/computer-science/storage)**: understanding that RAM is volatile and orders of magnitude
  faster than storage explains why databases and OSes cache aggressively.

## Related Pages

- [CPU & Processor Architecture](/knowledge-base/docs/computer-science/cpu-architecture)
- [Storage: HDD, SSD & NVMe](/knowledge-base/docs/computer-science/storage)
- [Operating Systems](/knowledge-base/docs/computer-science/operating-systems)
