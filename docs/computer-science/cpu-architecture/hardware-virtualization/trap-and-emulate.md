---
id: trap-and-emulate
title: Trap-and-Emulate and the Popek-Goldberg Condition
sidebar_label: Trap-and-Emulate
sidebar_position: 1
tags: [computer-science, cpu, virtualization, hypervisor]
---

# Trap-and-Emulate and the Popek-Goldberg Condition

A virtual machine runs a guest operating system kernel that believes it owns the machine: it
disables interrupts, loads page tables, talks to devices. The real owner is the **hypervisor** (also
called the virtual machine monitor, VMM), and it cannot let the guest really do those things. The
simplest way to get both is to run the guest directly on the CPU at full speed, and arrange for the
CPU to stop and call the hypervisor every time the guest tries something only the owner may do. This
page explains that scheme, the 1974 condition that says when a CPU supports it, and why x86 failed
that condition for thirty years.

**Prerequisites:** [Privilege Levels and Protection](../privilege-levels-and-protection.md) (rings,
privileged instructions), [Exceptions, Traps and Interrupts](../exceptions-traps-and-interrupts.md).

## Run deprivileged, trap, emulate

Run the guest kernel **deprivileged**, in user mode. Its ordinary instructions (arithmetic, loads,
branches) execute natively. When it executes a privileged instruction, the CPU raises a fault
because user mode may not do that. The fault goes to the hypervisor, which **emulates** the
instruction's effect on the guest's *virtual* state (the guest's virtual interrupt flag, its virtual
page-table base) and then resumes the guest after the instruction.

<Diagram flow title="One trapped instruction" accent="blue" caption="The guest never touches real privileged state. It runs natively until the next sensitive instruction.">
  <DiagramNode icon="user" title="Guest kernel, deprivileged">Executes cli (disable interrupts).</DiagramNode>
  <DiagramArrow label="privileged in user mode: fault" />
  <DiagramNode icon="shield" title="Hypervisor" accent>Decodes cli; clears the guest's virtual interrupt flag.</DiagramNode>
  <DiagramArrow label="resume at the next instruction" />
  <DiagramNode icon="user" title="Guest kernel">Continues natively, believing interrupts are off.</DiagramNode>
</Diagram>

## The Popek-Goldberg condition

Popek and Goldberg (1974) made this precise with two definitions:

- An instruction is **sensitive** if it reads or changes machine state the hypervisor must control
  (the interrupt flag, the page-table base, the current privilege level), or behaves differently
  depending on that state.
- An instruction is **privileged** if it traps when executed outside the most privileged mode.

**Theorem:** trap-and-emulate works if every sensitive instruction is privileged. Then every
sensitive action the guest takes traps, and the hypervisor sees it. A sensitive instruction that
does *not* trap is a hole: the guest either reads real state it should not see, or its attempt to
change state silently goes wrong, and the hypervisor never finds out.

## Why classic x86 failed

Robin and Irvine (2000) counted seventeen sensitive, unprivileged instructions in the Pentium. Two
examples:

<Simulator title="Deprivileged guest kernel on classic x86" accent="blue" caption="Behaviour of each instruction when the guest kernel runs in ring 3 under trap-and-emulate, before VT-x and AMD-V. From Robin and Irvine (2000) and the Intel SDM instruction entries." params={[
  { id: "ins", label: "Guest kernel executes", value: "popf", options: [
    { value: "cli", label: "cli (clear interrupt flag)" },
    { value: "movcr3", label: "mov cr3, rax (load page-table base)" },
    { value: "popf", label: "popf (load flags, including IF)" },
    { value: "sgdt", label: "sgdt (store GDT base)" },
  ] },
]}>
  {({ ins }) => {
    const R = {
      cli: [true, "Faults with #GP in ring 3 (when IOPL is below 3). The hypervisor emulates it.", "Sensitive and privileged: fine."],
      movcr3: [true, "Faults with #GP: control registers are ring 0 only. The hypervisor emulates it.", "Sensitive and privileged: fine."],
      popf: [false, "Does not fault. In ring 3 the write to the interrupt flag is silently ignored; the other flags change.", "Sensitive but not privileged: the guest thinks interrupts are off, the hypervisor never knew it tried."],
      sgdt: [false, "Does not fault. Returns the real GDT base, the hypervisor's, not the guest's.", "Sensitive but not privileged: the guest reads state that is not its own."],
    }[ins];
    return (
      <div>
        <SimBars items={[{ label: "Traps to hypervisor", value: R[0] ? 1 : 0, max: 1, highlight: !R[0], format: (v) => (v ? "yes" : "no") }]} />
        <p style={{ margin: "0.75rem 0 0.25rem" }}>{R[1]}</p>
        <p style={{ margin: 0 }}><strong>{R[2]}</strong></p>
      </div>
    );
  }}
</Simulator>

## The software workarounds

Before hardware help arrived, two techniques made x86 virtualization practical anyway:

- **Binary translation** (VMware, 1999). Before guest kernel code runs, the hypervisor scans it and
  rewrites each problematic instruction into a safe sequence that calls the hypervisor, caching the
  translated code. Guest user code runs untranslated.
- **Paravirtualization** (Xen, 2003). Change the guest kernel's source so it never executes the
  problematic instructions and calls the hypervisor explicitly instead, through **hypercalls**. Fast
  and simple, but the guest must be ported.

Both survive in modified form: paravirtual *devices* are the norm today (see
[I/O Virtualization](./iommu-and-device-passthrough.md)).

## Worked example: a guest disables interrupts with popf

A common kernel idiom saves the flags, disables interrupts, does some work, and restores the flags:

```text
pushf          ; save flags (IF = 1)
cli            ; IF = 0
...            ; critical section
popf           ; restore flags (IF = 1 again)
```

<Walkthrough title="The same idiom, deprivileged on classic x86" accent="blue">
  <Step title="pushf">

Pushes the *real* flags. Unprivileged, no trap. The guest sees the real IF, which the hypervisor
keeps at 1. <StepChange>Already a leak</StepChange>, though harmless here.

  </Step>
  <Step title="cli">

Faults. The hypervisor sets the guest's virtual IF to <StepChange>0</StepChange> and stops delivering
virtual interrupts to it.

  </Step>
  <Step title="popf">

Restores flags with IF = 1. In ring 3 the CPU ignores the IF bit and does not trap. The hypervisor
never learns that the guest re-enabled interrupts: the guest's virtual IF <StepChange>stays 0</StepChange>.

  </Step>
  <Step title="Result">

The guest believes interrupts are on; the hypervisor believes the guest wants them off. Timer
interrupts stop reaching the guest. This is why trap-and-emulate alone cannot run an unmodified x86
kernel.

  </Step>
</Walkthrough>

## Misconceptions

- **"Virtualization means emulating the CPU."** Emulation interprets every instruction. Trap-and-emulate
  runs nearly everything natively and handles only the sensitive few.
- **"Privileged and sensitive mean the same."** Sensitive is about *what an instruction touches*;
  privileged is about *whether it traps*. The theorem is the requirement that the first set be inside
  the second.
- **"x86 could not be virtualized before 2005."** It could and was, with binary translation and
  paravirtualization. It could not be virtualized by plain trap-and-emulate.

## Recall

<Arrange title="Classify each x86 instruction (before VT-x)" slots={["cli", "popf", "sgdt", "add"]} items={["Sensitive and privileged", "Sensitive, not privileged: silently ignores IF", "Sensitive, not privileged: leaks host state", "Not sensitive: runs natively"]} />

<Recall
  invariant="Trap-and-emulate works exactly when every sensitive instruction is privileged (Popek-Goldberg, 1974)."
  costs={[["Ordinary guest instruction", "native speed"], ["Sensitive instruction", "a trap plus emulation in the hypervisor"], ["Sensitive but unprivileged", "a correctness hole, not a cost"]]}
  reachFor="Explaining why VT-x and AMD-V were needed, and what binary translation and paravirtualization worked around."
  trap="Thinking that because cli traps, interrupt control is safe. popf changes IF too, and in ring 3 it does so silently." />

## References

- G. J. Popek and R. P. Goldberg, ["Formal Requirements for Virtualizable Third Generation Architectures"](https://dl.acm.org/doi/10.1145/361011.361073), *Communications of the ACM* 17(7), 1974.
- J. S. Robin and C. E. Irvine, "Analysis of the Intel Pentium's Ability to Support a Secure Virtual Machine Monitor", USENIX Security 2000.
- K. Adams and O. Agesen, ["A Comparison of Software and Hardware Techniques for x86 Virtualization"](https://dl.acm.org/doi/10.1145/1168857.1168860), ASPLOS 2006: binary translation.
- P. Barham et al., "Xen and the Art of Virtualization", SOSP 2003: paravirtualization.
- Intel SDM Vol. 2: `POPF` (IF not modified when CPL > IOPL), `CLI` (#GP when IOPL < CPL), `SGDT`.

## Related Pages

- [VT-x and AMD-V](./vt-x-and-amd-v.md): the hardware mode that makes sensitive instructions trap by configuration.
