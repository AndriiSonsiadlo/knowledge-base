---
id: nested-paging
title: "Nested Paging: EPT and NPT"
sidebar_label: Nested Paging
sidebar_position: 3
tags: [computer-science, cpu, virtualization, ept, npt, paging, tlb]
---

# Nested Paging: EPT and NPT

A guest kernel manages its own page tables, mapping its processes' virtual addresses to what it
believes are physical addresses. They are not: the hypervisor decides where guest memory really
lives. So every guest memory access needs two translations, and the hardware must do both without
calling the hypervisor on every page-table change. Nested paging does this, at a price paid on every
TLB miss: the two-dimensional page walk this page counts out.

**Prerequisites:** [VT-x and AMD-V](./vt-x-and-amd-v.md),
[Virtual Memory and Paging](../../memory-hierarchy/virtual-memory-and-paging.md),
[TLBs and Address Translation Hardware](../../memory-hierarchy/tlb-and-address-translation-hardware.md).

## Two translations

- Guest page tables: **guest-virtual (GVA) → guest-physical (GPA)**, owned by the guest kernel.
- Host tables: **guest-physical → host-physical (HPA)**, owned by the hypervisor.

**Shadow page tables** were the software answer: the hypervisor write-protects the guest's tables,
traps updates, and keeps a merged GVA → HPA table for the real MMU. Correct, but most guest
page-table writes cause a VM exit (write-protect faults); hypervisors reduce this by letting shadows
go out of sync and resynchronizing in batches.

**Nested paging** does both in hardware: Intel **EPT** (Extended Page Tables), AMD **NPT** (Nested
Page Tables, also RVI), Arm **stage-2 translation**. The guest edits its own tables freely; the MMU
walks both.

## The two-dimensional walk

Each guest page-table entry is found at a *guest-physical* address, so reading it first needs a
host walk. With L-level guest tables and L-level host tables:

- each of the L guest levels costs a host walk (L reads) plus the entry itself: L(L + 1);
- the final GPA of the data needs one more host walk: L;
- total (L + 1)² − 1. For 4 and 4 levels: **24 memory references** on a TLB miss, versus 4 natively.

<Simulator title="References on one TLB miss" accent="blue" caption="Worst case with no page-walk caches hit: (g + 1)(h + 1) - 1 for g guest and h host levels (Bhargava et al., ASPLOS 2008). Host large pages shorten h." params={[
  { id: "g", label: "Guest page-table levels (g)", min: 2, max: 5, value: 4 },
  { id: "h", label: "Host (EPT/NPT) levels (h)", min: 2, max: 5, value: 4, hint: "4-level; 5 with 5-level paging. A 2 MB host page removes one level from each host walk." },
]}>
  {({ g, h }) => {
    const total = (g + 1) * (h + 1) - 1;
    const rows = [];
    for (let i = 0; i <= g; i++) {
      const cells = [];
      for (let j = 0; j < h; j++) cells.push("h");
      if (i < g) cells.push("G");
      rows.push(cells);
    }
    return (
      <div>
        <div role="img" aria-label={`Grid of ${total} memory references`} style={{ display: "grid", gap: "3px", marginBottom: "0.75rem" }}>
          {rows.map((r, i) => (
            <div key={i} style={{ display: "flex", gap: "3px", alignItems: "center" }}>
              <span style={{ width: "6.5rem", fontSize: "0.75rem" }}>{i < g ? `guest level ${g - i}` : "data GPA"}</span>
              {r.map((c, j) => (
                <span key={j} style={{ width: "1.6rem", height: "1.4rem", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: "0.7rem", borderRadius: "3px", border: "1px solid var(--kb-dg-stroke)", background: c === "G" ? "var(--kb-dg-accent)" : "transparent", color: c === "G" ? "var(--kb-dg-bg)" : "var(--kb-dg-text)" }}>{c}</span>
              ))}
            </div>
          ))}
        </div>
        <p style={{ fontSize: "0.8rem", margin: "0 0 0.5rem" }}>h = host table read, G = guest table entry read.</p>
        <SimBars items={[
          { label: "Nested walk", value: total, max: 35, highlight: true, format: (v) => `${v} refs` },
          { label: "Native walk", value: g, max: 35, format: (v) => `${v} refs` },
        ]} />
      </div>
    );
  }}
</Simulator>

## Worked example: counting the 24

<Walkthrough title="One GVA translated under 4-level EPT" accent="blue">
  <Step title="Guest CR3 holds a GPA">

The guest's top-level table is at a guest-physical address. Walk EPT for it: <StepChange>4 reads</StepChange>,
then read the guest level-4 entry: 1. Running total 5.

  </Step>
  <Step title="Guest levels 3, 2, 1">

Each entry read points to the next table by GPA, so each needs another 4-read EPT walk plus the entry
read: 3 x 5 = 15. Running total <StepChange>20</StepChange>.

  </Step>
  <Step title="The data's GPA">

The guest's leaf entry gives the data page's GPA. One last EPT walk: 4. Total
<StepChange>24</StepChange> memory references, versus 4 for the same miss natively.

  </Step>
</Walkthrough>

Real hardware rarely pays all 24: page-walk caches hold intermediate entries, and the TLB caches the
final GVA → HPA result. That is why TLB reach matters even more in a VM, and why backing guest memory
with large host pages is one of the most effective VM performance settings.

## Misconceptions

- **"Nested paging removes the cost of virtual memory in VMs."** It removes exits on page-table
  updates and moves the cost to TLB misses.
- **"The guest knows its real physical addresses."** It sees only GPAs; the HPA is the hypervisor's.

## Recall

<Arrange title="Match each memory scheme to its main cost" slots={["Shadow page tables", "Nested paging (EPT/NPT)", "Native paging"]} items={["A VM exit on every guest page-table write", "Up to 24 references per TLB miss (4+4 levels)", "Up to 4 references per TLB miss"]} />

<Recall
  invariant="Every guest page-table pointer is a guest-physical address, so each guest level needs a full host walk: (g+1)(h+1) - 1 references."
  costs={[["4-level guest, 4-level host, no caching", "24 references"], ["Native 4-level", "4 references"], ["Guest page-table update with EPT", "no exit"]]}
  reachFor="Explaining why large pages and TLB reach matter so much for VM performance."
  trap="Assuming a VM's memory access costs the same as native. It does on a TLB hit, and is far worse on a miss." />

## References

- R. Bhargava, B. Serebrin, F. Spadini, S. Manne, ["Accelerating Two-Dimensional Page Walks for Virtualized Systems"](https://dl.acm.org/doi/10.1145/1346281.1346286), ASPLOS 2008.
- Intel SDM Vol. 3C, chapter 29 "VMX Support for Address Translation": EPT.
- [AMD64 Architecture Programmer's Manual](https://www.amd.com/en/support/tech-docs/amd64-architecture-programmers-manual-volumes-1-5) Vol. 2, section 15.25 "Nested Paging".

## Related Pages

- [I/O Virtualization and Device Passthrough](./iommu-and-device-passthrough.md): the same translation idea applied to device DMA.
