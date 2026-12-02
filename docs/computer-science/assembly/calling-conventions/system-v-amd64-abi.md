---
id: system-v-amd64-abi
title: The System V AMD64 Calling Convention
sidebar_label: System V AMD64 ABI
sidebar_position: 2
tags: [computer-science, assembly, low-level, x86-64, calling-convention, abi, linux]
---

# The System V AMD64 Calling Convention

The stack and `call`/`ret` let a function be entered and left, but they say nothing about where the
caller should put the arguments, where the result comes back, or which registers still hold their
old values afterwards. Code from two different compilers, or from a compiler and a hand-written
assembly routine, can only call each other if both follow the same answers. That agreement is a
**calling convention**. On Linux, macOS, the BSDs and other Unix-like systems on x86-64, it is the
one defined in the **System V AMD64 psABI** (processor-specific ABI supplement).

The convention is one part of the platform [ABI](../../../programming/cpp/12-low-level-and-platform/01-abi.md),
which also fixes type sizes, struct layout and object-file format. Windows uses a different
convention on the same hardware; [Windows x64 Calling Convention](./windows-x64-abi.md) compares them.

**Prerequisites:** [The Call Stack](./the-call-stack.md).

## Six rules in one picture

<Diagram title="What a System V call agrees on" accent="blue" caption="The caller fills argument registers and the stack, then calls. The callee may destroy caller-saved registers but must return callee-saved ones unchanged.">
  <DiagramRow>
    <DiagramGroup label="Caller provides">
      <DiagramNode title="Integer and pointer args">rdi, rsi, rdx, rcx, r8, r9, then the stack</DiagramNode>
      <DiagramNode title="Floating-point args">xmm0 to xmm7, then the stack</DiagramNode>
      <DiagramNode title="Alignment">rsp is a multiple of 16 at the call</DiagramNode>
    </DiagramGroup>
    <DiagramArrow direction="right" label="call" />
    <DiagramGroup label="Callee promises">
      <DiagramNode title="Result" accent>rax (and rdx), or xmm0 (and xmm1)</DiagramNode>
      <DiagramNode title="Preserved">rbx, rbp, r12 to r15, rsp</DiagramNode>
      <DiagramNode title="Red zone">may use 128 bytes below rsp without moving it</DiagramNode>
    </DiagramGroup>
  </DiagramRow>
</Diagram>

All facts on this page come from the psABI, section 3.2 ("Function Calling Sequence") unless stated.
Every listing is GCC 15.2 `-O2 -masm=intel -fno-asynchronous-unwind-tables -fcf-protection=none` for
x86-64 Linux, compiled with the callee in another file so the call cannot be optimised away.

## Arguments go in registers first

The psABI classifies each argument. **INTEGER** class (integers of any width, pointers, `bool`,
`char`) takes the next free register of `rdi`, `rsi`, `rdx`, `rcx`, `r8`, `r9`. **SSE** class
(`float`, `double`) takes the next of `xmm0` to `xmm7`. The two sequences are counted
**independently**: a `double` in position 2 does not use up `rsi`.

```nasm title="mixed.c"
; double mixed(int i, double x, long long j) { return i * x + j; }
mixed:
    movapd   xmm1, xmm0      ; x arrived in xmm0 (first SSE argument)
    pxor     xmm0, xmm0
    cvtsi2sd xmm0, edi       ; i arrived in edi (first INTEGER argument)
    mulsd    xmm0, xmm1
    pxor     xmm1, xmm1
    cvtsi2sd xmm1, rsi       ; j arrived in rsi (second INTEGER argument, although it is third overall)
    addsd    xmm0, xmm1      ; result in xmm0
    ret
```

Arguments that do not fit go on the stack, pushed so that the 7th integer argument ends up at the
lowest address, just above the return address. Small structs (up to 16 bytes) are split into 8-byte
pieces and classified piece by piece; larger ones are passed in memory. The C++ section's
[Calling Conventions](../../../programming/cpp/04-functions-and-call-mechanics/calling-conventions.md)
page works through struct and class cases.

Here is a caller with eight arguments. Look at how it gets the last two onto the stack:

```nasm title="call_sum8.c"
; long long call_sum8(void) { return sum8(1, 2, 3, 4, 5, 6, 7, 8); }
call_sum8:
    sub  rsp, 8        ; padding: keeps rsp 16-byte aligned at the call (see below)
    mov  r9d, 6
    mov  r8d, 5
    mov  ecx, 4
    push 8             ; 8th argument, pushed first, so it lands at the higher address
    mov  edx, 3
    mov  esi, 2
    mov  edi, 1
    push 7             ; 7th argument, now at [rsp]
    call sum8
    add  rsp, 24       ; caller removes its own arguments and the padding
    ret
```

Inside `sum8`, after `call` pushed the return address, the 7th argument is at `[rsp+8]` and the 8th
at `[rsp+16]`: GCC compiles the callee to `add rax, QWORD PTR 8[rsp]` and `add rax, QWORD PTR 16[rsp]`.
The **caller** cleans up the stack arguments, which is what lets variadic functions like `printf`
work.

## The result comes back in rax

An INTEGER result returns in `rax`; a second 8-byte piece (a 16-byte struct, or `__int128`) uses
`rdx`. An SSE result returns in `xmm0` (and `xmm1`). A struct too large for registers is returned
through memory: the caller passes a hidden pointer to the destination as an invisible first argument
in `rdi`, and the callee returns that same pointer in `rax`.

## Who saves which register

A call would be useless if the callee could destroy every register, and slow if it had to preserve
every register. The psABI splits them (Figure 3.4, "Register Usage"):

| Class | Registers | Rule |
|---|---|---|
| **Caller-saved** (volatile) | `rax`, `rcx`, `rdx`, `rsi`, `rdi`, `r8` to `r11`, `xmm0` to `xmm15` | The callee may overwrite them. A caller that needs a value after the call must keep it elsewhere. |
| **Callee-saved** (non-volatile) | `rbx`, `rbp`, `r12` to `r15`, and `rsp` | A callee that uses one must restore it before `ret`. |

`r10` and `r11` carry no ordinary arguments. The psABI calls both temporary registers; `r10` also
passes the static chain pointer for nested functions (a GCC extension), and `r11` is free scratch,
which code inserted between caller and callee, such as linker stubs, can use without saving.

This function needs `kept` to survive the call to `helper`. It parks it in a callee-saved register,
and so must save that register itself:

```nasm title="keep.c"
; long long keep(long long x) { long long kept = x * 3; return helper(x) + kept; }
keep:
    push rbx               ; we will use rbx, so preserve our caller's value
    mov  rbx, rdi          ; x survives the call in rbx: helper must not change it
    call helper            ; x is still in rdi as helper's argument
    mov  rdx, rax
    lea  rax, [rbx+rbx*2]  ; kept = x * 3, computed after the call from the safe copy
    pop  rbx               ; give the caller its rbx back
    add  rax, rdx
    ret
```

The `push rbx` also does a second job: on entry `rsp` is 8 past a multiple of 16 (the return
address), and one more push restores the alignment for the inner `call`.

## The stack must be 16-byte aligned at every call

The psABI requires the end of the argument area, which is `rsp` at the moment of the `call`, to be a
multiple of 16. After `call` pushes the return address, the callee therefore starts with `rsp`
ending in `8`. Compilers rely on this: SSE instructions like `movaps` fault on a misaligned 16-byte
memory operand, so a misaligned call can crash deep inside a library function, far from the bug.

Count the bytes a function puts on the stack before its call. On entry `rsp mod 16 = 8`:

<Simulator title="Is this call aligned?" accent="amber" params={[
  { id: "pushes", label: "push instructions before the call", min: 0, max: 6, value: 1 },
  { id: "sub", label: "sub rsp, N", min: 0, max: 64, step: 8, value: 0, unit: "bytes" },
]}>
  {({ pushes, sub }) => {
    const used = 8 + pushes * 8 + sub;
    const ok = used % 16 === 0;
    return (
      <div>
        <SimBars items={[
          { label: "return address", value: 8, max: 120, format: (v) => `${v} B` },
          { label: "pushes", value: pushes * 8, max: 120, format: (v) => `${v} B` },
          { label: "sub rsp", value: sub, max: 120, format: (v) => `${v} B` },
          { label: "total below the 16-aligned point", value: used, max: 120, highlight: true, format: (v) => `${v} B` },
        ]} />
        <div className="kb-sim__big">{ok ? "Aligned: rsp mod 16 = 0 at the call" : "Misaligned: rsp mod 16 = 8 at the call"}</div>
        <p className="kb-sim__note">{ok ? "Matches the ABI. keep (1 push) and call_sum8 (sub 8 plus 2 pushes) are both in this state." : "Add or remove one 8-byte push, or change N by 8. A -O0 prologue (push rbp) plus sub rsp, 32 is aligned."}</p>
      </div>
    );
  }}
</Simulator>

## The red zone

A function that calls nothing (a **leaf function**) may store up to 128 bytes **below** `rsp`
without moving `rsp` first. The psABI promises that signal and interrupt handlers will not touch
this **red zone**, so the leaf saves the `sub`/`add` pair. GCC uses it even at `-O0`:

<Tabs groupId="redzone">
<TabItem value="default" label="Default (red zone)">

```nasm title="square, gcc 15.2 -O0"
square:
    push rbp
    mov  rbp, rsp
    mov  DWORD PTR -4[rbp], edi   ; rbp == rsp here, so this is below rsp
    mov  eax, DWORD PTR -4[rbp]
    imul eax, eax
    pop  rbp
    ret
```

</TabItem>
<TabItem value="nored" label="-mno-red-zone">

```nasm title="square, gcc 15.2 -O0 -mno-red-zone"
square:
    push rbp
    mov  rbp, rsp
    sub  rsp, 8                   ; must reserve the space first
    mov  DWORD PTR -4[rbp], edi
    mov  eax, DWORD PTR -4[rbp]
    imul eax, eax
    leave
    ret
```

</TabItem>
</Tabs>

The Linux kernel is built with `-mno-red-zone`: in kernel mode an interrupt is delivered on the
current stack and would overwrite whatever sits below `rsp`.

## Smaller rules worth recognising

- **Variadic calls set `al`.** For a function like `printf`, `al` holds an upper bound on the number
  of vector registers used for arguments. `printf("%d %f\n", n, x)` compiles with `mov eax, 1`
  before the call: one `double` in `xmm0`.
- **The direction flag is clear** (`DF = 0`) on entry and must be clear on return, so string
  instructions run forward.
- **System calls use a different convention.** The kernel takes the call number in `rax` and the
  fourth argument in `r10` instead of `rcx`; the Linux section's
  [register ABI for syscalls](../../../linux/05-syscalls-and-the-boundary/arguments-return-values-and-errno.md)
  owns those rules.

## Pitfalls

- **Assuming a caller-saved register survives a call.** If a value lives in `rcx` before `call`, it
  must be treated as garbage after. Compilers move such values into `rbx`/`r12`-`r15` or to the stack.
- **Forgetting to restore a callee-saved register** in hand-written assembly. The caller breaks
  later, in code that looks unrelated.
- **Misaligning the stack** by an odd number of 8-byte pushes before a call. It often works until a
  callee uses an aligned SSE instruction.
- **Counting SSE arguments with integer slots.** `f(int, double, int)` passes the ints in `edi` and
  `esi`, not `edi` and `edx`.
- **Using the red zone in a non-leaf function, or in kernel code.** A `call` writes its return
  address exactly there.

## Recall

<Arrange title="Match the register to its System V role" slots={["1st integer argument", "4th integer argument", "1st floating-point argument", "Integer return value", "Callee-saved", "Caller-saved, not used for arguments or the return value"]} items={["rdi", "rcx", "xmm0", "rax", "rbx", "r11"]} />

<Recall
  invariant="Integer args rdi, rsi, rdx, rcx, r8, r9; FP args xmm0-7, counted separately; return in rax/xmm0. Callee saves rbx, rbp, r12-r15."
  costs={[["Stack arguments", "7th integer at [rsp+8] on entry; caller cleans up"], ["Alignment", "rsp multiple of 16 at the call, so 8 past one on entry"], ["Red zone", "128 bytes below rsp for leaf functions"]]}
  reachFor="Reading any Linux or macOS x86-64 call site, writing assembly callable from C, or debugging a crash after a call."
  trap="Treating rcx, rdx, rsi, rdi or r8-r11 as preserved across a call. They are the callee's to destroy." />

## References

- H. J. Lu et al., [System V Application Binary Interface, AMD64 Architecture Processor Supplement](https://gitlab.com/x86-psABIs/x86-64-ABI): section 3.2 (function calling sequence), Figure 3.4 (register usage), section 3.2.2 (stack frame, alignment, red zone), section 3.2.3 (parameter passing and classification), section 3.5.7 (variable argument lists).
- GCC, [x86 Options](https://gcc.gnu.org/onlinedocs/gcc/x86-Options.html): `-mno-red-zone`.
- Listings: GCC 15.2.0 (Ubuntu 15.2.0-16ubuntu1), flags as stated above each listing, x86-64 Linux.

## Related Pages

- [Windows x64 Calling Convention](./windows-x64-abi.md): the same hardware with different rules.
- [A Call Traced Step by Step](./worked-call-trace.md): the alignment, spills and red zone of this page, executed.
- [Recognising Calls and Frames](../reading-disassembly/recognising-calls-and-frames.md): spotting these rules in a disassembly.
