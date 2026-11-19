---
id: iommu-and-device-passthrough
title: I/O Virtualization and Device Passthrough
sidebar_label: I/O and Passthrough
sidebar_position: 4
tags: [computer-science, cpu, virtualization, iommu, virtio, passthrough]
---

# I/O Virtualization and Device Passthrough

With [VT-x](./vt-x-and-amd-v.md) the guest's CPU work runs natively and with
[nested paging](./nested-paging.md) its memory accesses do too. Devices are the remaining problem: a
guest driver talks to device registers and the device writes guest memory by DMA. There are three
answers, the same three the CPU had: emulate the device, design a device for virtualization, or hand
a real device to the guest. They trade speed against needing special drivers and hardware.

**Prerequisites:** [VT-x and AMD-V](./vt-x-and-amd-v.md),
[DMA and the IOMMU](../../buses-and-io/dma-and-iommu.md) (what DMA is and how an IOMMU translates it).

## Three models

<Simulator title="Compare the three device models" accent="blue" caption="Qualitative comparison. Exits per I/O depend on the device and driver; the relative ordering is the point." params={[
  { id: "m", label: "Device model", value: "pv", options: [
    { value: "emu", label: "Emulated (e.g. e1000 NIC)" },
    { value: "pv", label: "Paravirtual (virtio)" },
    { value: "pt", label: "Passthrough (VFIO + IOMMU)" },
  ] },
]}>
  {({ m }) => {
    const D = {
      emu: ["Every guest driver access to a device register is a VM exit, handled by a software model of a real device.", "Unmodified: the guest's stock driver works.", "None", 3],
      pv: ["Guest and host share rings of buffer descriptors in memory; the guest notifies once per batch.", "A virtio driver in the guest (standard in Linux).", "None", 2],
      pt: ["The real device is assigned to the guest; its native driver programs it directly and the device DMAs into guest memory.", "The device's native driver.", "An IOMMU to confine DMA; the device cannot be shared unless it supports SR-IOV.", 1],
    }[m];
    return (
      <div>
        <SimBars items={[{ label: "Exits per I/O (relative)", value: D[3], max: 3, highlight: true, format: (v) => ["", "fewest", "few", "many"][v] }]} />
        <p style={{ margin: "0.75rem 0 0.25rem" }}>{D[0]}</p>
        <p style={{ margin: "0 0 0.25rem" }}><strong>Guest needs:</strong> {D[1]}</p>
        <p style={{ margin: 0 }}><strong>Hardware needs:</strong> {D[2]}</p>
      </div>
    );
  }}
</Simulator>

## Why passthrough needs an IOMMU

A device performing DMA uses addresses the driver gave it. In a guest, the driver writes
*guest-physical* addresses. Without translation the device would write to those host-physical
addresses: some other VM's memory, or the hypervisor's. An **IOMMU** (Intel VT-d, AMD-Vi, Arm SMMU)
puts a page table in front of the device, mapping its addresses through the guest's GPA → HPA map and
blocking everything else. The IOMMU mechanism itself is explained on
[DMA and the IOMMU](../../buses-and-io/dma-and-iommu.md); here it is the thing that makes assigning a
device to a guest safe.

<Diagram flow title="A passthrough NIC writes a received packet" accent="blue">
  <DiagramNode icon="network" title="NIC">DMA write to buffer address 0x5000 (a guest-physical address)</DiagramNode>
  <DiagramArrow label="every DMA goes through" />
  <DiagramNode icon="shield" title="IOMMU" accent>Device's table: GPA 0x5000 → HPA of the guest's page. Anything unmapped is blocked.</DiagramNode>
  <DiagramArrow label="translated write" />
  <DiagramNode icon="memory-stick" title="Guest memory">Packet lands where the guest driver expects it.</DiagramNode>
</Diagram>

**SR-IOV** lets one physical device present several virtual functions, each assignable to a different
guest, so passthrough no longer means one device per VM.

## Misconceptions

- **"Passthrough is just giving the VM a PCI address."** Without an IOMMU it is a full escape: the
  device can DMA anywhere in host memory.
- **"Paravirtual means slow."** virtio was designed to batch work and minimise exits; it is the
  default for KVM guests.

## Recall

<Arrange title="Order from most to fewest VM exits per I/O" items={["Emulated device", "Paravirtual device (virtio)", "Passthrough device with IOMMU"]} />

<Recall
  invariant="A device's DMA addresses must be translated and confined exactly like the guest's CPU accesses; the IOMMU does that for passthrough."
  costs={[["Emulated device", "an exit per register access"], ["virtio", "an exit per batch notification"], ["Passthrough", "near native, needs IOMMU"]]}
  reachFor="Choosing a device model for a VM, or explaining why VFIO requires the IOMMU to be enabled."
  trap="Enabling passthrough on a system with the IOMMU off. The guest's device can then read and write host memory." />

## References

- Intel, *Virtualization Technology for Directed I/O Architecture Specification* (VT-d).
- AMD, *AMD I/O Virtualization Technology (IOMMU) Specification*.
- OASIS, [*Virtual I/O Device (VIRTIO) Specification* v1.2](https://docs.oasis-open.org/virtio/virtio/v1.2/virtio-v1.2.html).
- PCI-SIG, *Single Root I/O Virtualization and Sharing Specification*.

## Related Pages

- [virtio and Paravirtualization](../../../linux/15-containers-and-virtualization/virtio-and-paravirtualization.md): the Linux side of paravirtual devices.
- [DMA and the IOMMU](../../buses-and-io/dma-and-iommu.md): the IOMMU in full.
