---
id: vt-x-and-amd-v
title: VT-x and AMD-V
sidebar_label: VT-x and AMD-V
sidebar_position: 2
tags: [computer-science, cpu, virtualization, vt-x, amd-v, hypervisor]
---

# VT-x and AMD-V

[Trap-and-emulate](./trap-and-emulate.md) fails on classic x86 because some sensitive instructions
do not trap in user mode. Intel **VT-x** (2005) and AMD **AMD-V** (2006, also called SVM) fix this
without changing those instructions one by one. They add a second privilege axis, orthogonal to the
rings: the guest kernel runs in ring 0 of a *guest* mode, and the hypervisor decides, by
configuration, which events in that mode hand control back. This page covers that mode, the
transitions in and out of it, and why the transitions are what virtualization performance is about.

**Prerequisites:** [Trap-and-Emulate](./trap-and-emulate.md),
[Privilege Levels and Protection](../privilege-levels-and-protection.md).

## Root and non-root mode

- **VMX root operation** (AMD: host mode) is where the hypervisor runs.
- **VMX non-root operation** (AMD: guest mode) is where the guest runs, *including its kernel in
  ring 0*.

<Diagram title="Two axes of privilege" accent="blue" caption="Rings still exist inside each mode. Non-root ring 0 feels fully privileged to the guest, but configured events exit to root mode.">
  <DiagramRow>
    <DiagramGroup label="VMX non-root (guest)">
      <DiagramNode icon="user" title="Ring 3">Guest applications</DiagramNode>
      <DiagramNode icon="cpu" title="Ring 0">Guest kernel, unmodified</DiagramNode>
    </DiagramGroup>
    <DiagramArrow direction="right" label="VM exit" />
    <DiagramGroup label="VMX root (host)">
      <DiagramNode icon="shield" title="Hypervisor" accent>Handles the exit, then VM entry back</DiagramNode>
    </DiagramGroup>
  </DiagramRow>
</Diagram>

Because the guest kernel really runs in ring 0, `popf` changes the guest's IF correctly and `cli`
needs no trap at all. What the hypervisor must see (I/O, control registers, some MSRs, `CPUID`) is
made to exit by configuration, so the Popek-Goldberg condition holds by construction.

## The control structure

The CPU keeps both worlds' state in memory, one structure per virtual CPU (vCPU):

- the **VMCS** (Virtual Machine Control Structure) on Intel, accessed with `VMREAD`/`VMWRITE`;
- the **VMCB** (Virtual Machine Control Block) on AMD, ordinary memory.

It holds the guest's register state, the host state to return to, and the **controls**: bitmaps and
flags saying which events exit.

- **VM entry** (`VMLAUNCH`/`VMRESUME` on Intel, `VMRUN` on AMD) loads guest state and runs the guest.
- **VM exit**: the CPU saves guest state into the VMCS, records the **exit reason** and a
  qualification, loads host state, and jumps to the hypervisor's fixed entry point.

## Worked example: a guest executes CPUID

On Intel, `CPUID` in non-root mode always exits (SDM Vol. 3C lists it as unconditional). Pick an
event and follow it; the timeline shows which world owns the CPU.

<Simulator title="Who handles each guest event" accent="blue" caption="Typical configuration of a KVM-style hypervisor on Intel VT-x. Exit behaviour from SDM Vol. 3C chapter on VMX non-root operation; the hypervisor actions describe common practice, not fixed hardware rules. Chips are numbered in time order." params={[
  { id: "ev", label: "Guest event", value: "cpuid", options: [
    { value: "add", label: "add rax, rbx" },
    { value: "cli", label: "cli in guest ring 0" },
    { value: "cpuid", label: "cpuid" },
    { value: "out", label: "out to an emulated serial port" },
    { value: "cr3", label: "mov cr3 (with EPT)" },
    { value: "hlt", label: "hlt (vCPU idle)" },
  ] },
]}>
  {({ ev }) => {
    const E = {
      add: [false, "Ordinary instruction: never exits.", "-"],
      cli: [false, "Changes the guest's real IF in non-root mode. No exit needed.", "-"],
      cpuid: [true, "Unconditional exit on Intel. Exit reason: CPUID.", "Return a filtered virtual CPU identity, advance guest RIP, VM entry."],
      out: [true, "Exits if the port is set in the I/O bitmap. Exit reason: I/O instruction.", "Emulate the device register, often forwarded to a user-space device model."],
      cr3: [false, "With EPT the guest owns its own page tables; CR3 loads need not exit.", "-"],
      hlt: [true, "Exits when HLT exiting is enabled (the usual setting).", "Deschedule the vCPU thread until an interrupt is pending."],
    }[ev];
    const steps = E[0] ? ["Guest", "Exit: save guest state", "Hypervisor handler", "Entry: load guest state", "Guest"] : ["Guest", "Guest", "Guest"];
    return (
      <div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.35rem", marginBottom: "0.75rem" }}>
          {steps.map((s, i) => (
            <span key={i} style={{ padding: "0.2rem 0.5rem", borderRadius: "6px", border: "1px solid var(--kb-dg-stroke)", fontSize: "0.8rem", background: s === "Guest" ? "transparent" : "var(--kb-dg-accent)", color: s === "Guest" ? "var(--kb-dg-text)" : "var(--kb-dg-bg)" }}>{i + 1}. {s}</span>
          ))}
        </div>
        <p style={{ margin: "0 0 0.25rem" }}><strong>{E[0] ? "VM exit." : "Runs natively."}</strong> {E[1]}</p>
        {E[0] && <p style={{ margin: 0 }}>Hypervisor: {E[2]}</p>}
      </div>
    );
  }}
</Simulator>

## Why exits are what matters

An exit is a world switch: dozens of state fields saved and loaded, different page tables, the
pipeline drained. An Intel tuning article characterizes one transition, approximately, as costing
"hundreds or thousands of cycles" (no specific microarchitecture given), and
the hypervisor's handler runs on top of that. Mitigations for speculative-execution attacks added
more work per transition. So most later virtualization features exist to **avoid** exits rather
than speed them up:

- **EPT/NPT**: no exits for guest page-table updates ([Nested Paging](./nested-paging.md)).
- **APICv** (Intel) and **AVIC** (AMD): the guest accesses its virtual interrupt controller without
  exiting.
- **Posted interrupts**: interrupts delivered into a running guest without an exit.

Adams and Agesen (2006) measured first-generation VT-x as often *slower* than VMware's binary
translation, precisely because exits were frequent and costly.

## Arm: a dedicated exception level

AArch64 builds the hypervisor into its privilege ladder instead of adding an axis: **EL2** sits
between the guest kernel at EL1 and the secure monitor at EL3. EL2's system registers choose which
EL1 actions trap to EL2, and **stage-2 translation** is Arm's nested paging. **VHE** (Virtualization
Host Extensions, Armv8.1) lets a host kernel such as Linux with KVM run at EL2 directly.

## Misconceptions

- **"The guest kernel runs in ring 1 or 3 under VT-x."** It runs in ring 0 of non-root mode.
- **"VT-x makes virtualization free."** Non-exiting code runs natively; every exit is expensive. A
  workload's virtualization overhead is roughly its exit count times exit cost.
- **"The hypervisor emulates every privileged instruction."** Only the ones configured to exit.

## Recall

<Arrange title="Order a VM exit and return" items={["Guest executes cpuid in non-root mode", "CPU saves guest state into the VMCS and records the exit reason", "CPU loads host state; hypervisor runs", "Hypervisor writes the result and advances guest RIP", "VMRESUME loads guest state and continues the guest"]} />

<Recall
  invariant="The guest runs in non-root ring 0 natively; only events the hypervisor configured in the VMCS/VMCB cause a VM exit."
  costs={[["Non-exiting instruction", "native"], ["VM exit and re-entry", "hundreds to thousands of cycles (Intel), plus the handler"], ["CPUID on Intel", "always exits"]]}
  reachFor="Explaining where VM overhead comes from, and why features like EPT and posted interrupts exist."
  trap="Measuring a VM's speed by its instruction mix. Count its exits instead." />

## References

- Intel SDM Vol. 3C, chapters on VMX: VMCS layout, VM entry and exit, exit reasons, instructions that cause exits unconditionally.
- [AMD64 Architecture Programmer's Manual](https://www.amd.com/en/support/tech-docs/amd64-architecture-programmers-manual-volumes-1-5) Vol. 2, chapter "Secure Virtual Machine": VMCB, `VMRUN`, intercepts.
- Intel, ["Improving Performance of VM Workloads by Optimizing Poll Time"](https://www.intel.com/content/www/us/en/developer/articles/technical/improving-performance-vm-workloads-opt-poll-time.html): the "hundreds or thousands of cycles" figure.
- K. Adams and O. Agesen, ["A Comparison of Software and Hardware Techniques for x86 Virtualization"](https://dl.acm.org/doi/10.1145/1168857.1168860), ASPLOS 2006.
- Arm, [Arm Architecture Reference Manual for A-profile architecture](https://developer.arm.com/documentation/ddi0487/latest): EL2, stage 2 translation, VHE.

## Related Pages

- [Nested Paging](./nested-paging.md): how guest memory is translated without exits.
- [KVM and Hardware Virtualization](../../../linux/15-containers-and-virtualization/kvm-and-hardware-virtualization.md): how Linux turns this hardware into a hypervisor.
- [Virtualization and Isolation](../../operating-systems/virtualization-and-isolation.md): VMs compared with containers.
