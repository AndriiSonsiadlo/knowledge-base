---
id: windows-x64-abi
title: The Windows x64 Calling Convention
sidebar_label: Windows x64 ABI
sidebar_position: 3
tags: [computer-science, assembly, low-level, x86-64, calling-convention, abi, windows]
---

# The Windows x64 Calling Convention

Windows runs on the same x86-64 processors as Linux, but Microsoft defined its own calling
convention. Same registers, same `call` and `ret`, different agreement about which register carries
which argument and which ones survive a call. Assembly written for one platform reads garbage
arguments on the other without any error, so anyone reading Windows binaries, crash dumps, or
cross-platform assembly needs both sets of rules.

This page covers what Windows does differently from the [System V convention](./system-v-amd64-abi.md):
positional argument slots, the 32-byte shadow space, a larger set of preserved registers, and
stricter rules about prologues.

**Prerequisites:** [The System V AMD64 Calling Convention](./system-v-amd64-abi.md).

## One slot per argument position

Windows passes the first **four** arguments in registers, and each position has exactly one slot.
Argument 1 uses `rcx` if it is an integer or pointer and `xmm0` if it is floating point; argument 2
uses `rdx` or `xmm1`; then `r8` or `xmm2`; then `r9` or `xmm3`. A `double` in position 2 burns
position 2 for good, where System V would count it separately. Everything from argument 5 is on the
stack.

Type a parameter list and compare where each argument lands:

<Simulator title="Where do the arguments go?" accent="blue" params={[
  { id: "sig", label: "Parameter types, comma separated", kind: "text", value: "int, double, long, float, int, int, int, char*" },
]}>
  {({ sig }) => {
    const types = sig.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 12);
    const isFp = (t) => /^(float|double)$/.test(t);
    const sysInt = ["rdi", "rsi", "rdx", "rcx", "r8", "r9"];
    let ni = 0, nf = 0, sysStack = 0;
    const winInt = ["rcx", "rdx", "r8", "r9"];
    const rows = types.map((t, k) => {
      let sys;
      if (isFp(t)) sys = nf < 8 ? `xmm${nf++}` : `stack +${8 + 8 * sysStack++}`;
      else sys = ni < 6 ? sysInt[ni++] : `stack +${8 + 8 * sysStack++}`;
      const win = k < 4 ? (isFp(t) ? `xmm${k}` : winInt[k]) : `stack +${40 + 8 * (k - 4)}`;
      return { k, t, sys, win };
    });
    return (
      <div>
        <table>
          <thead><tr><th>#</th><th>Type</th><th>System V</th><th>Windows x64</th></tr></thead>
          <tbody>{rows.map((r) => (<tr key={r.k}><td>{r.k + 1}</td><td><code>{r.t}</code></td><td><code>{r.sys}</code></td><td><code>{r.win}</code></td></tr>))}</tbody>
        </table>
        <p className="kb-sim__note">"stack +N" is the offset from rsp on entry to the callee. Types named float or double are floating point; everything else is treated as an integer or pointer of at most 8 bytes. Structs are out of scope here.</p>
      </div>
    );
  }}
</Simulator>

With the default list, System V uses all six integer registers and two vector registers and puts
nothing on the stack; Windows uses four registers and puts four arguments on the stack. Add a ninth
parameter to see System V spill too.

## Shadow space: 32 bytes the caller always reserves

Before every call, the Windows caller reserves 32 bytes on the stack directly above the return
address, one 8-byte **home** slot for each register argument, even if the callee takes fewer than
four arguments. The callee may spill `rcx`, `rdx`, `r8`, `r9` there (debug builds and variadic
functions do). That is why the first stack argument sits at `[rsp+40]` on entry, not `[rsp+8]`:
8 bytes of return address plus 32 bytes of shadow space.

The same 8-argument call compiled both ways (`sum8` in another file):

<Tabs groupId="abi">
<TabItem value="sysv" label="System V (GCC 15.2)">

```nasm title="call_sum8.c, gcc -O2"
call_sum8:
    sub  rsp, 8          ; alignment padding
    mov  r9d, 6
    mov  r8d, 5
    mov  ecx, 4
    push 8
    mov  edx, 3
    mov  esi, 2
    mov  edi, 1
    push 7
    call sum8
    add  rsp, 24
    ret
```

</TabItem>
<TabItem value="win" label="Windows x64 (Clang 21.1)">

```nasm title="call_sum8.c, clang -O2 --target=x86_64-pc-windows-msvc"
call_sum8:
    sub  rsp, 72                     ; 32 shadow + 32 for args 5-8 + 8 alignment
    mov  qword ptr [rsp + 56], 8     ; arguments 5-8 stored above the shadow space
    mov  qword ptr [rsp + 48], 7
    mov  qword ptr [rsp + 40], 6
    mov  qword ptr [rsp + 32], 5
    mov  ecx, 1                      ; arguments 1-4 in rcx, rdx, r8, r9
    mov  edx, 2
    mov  r8d, 3
    mov  r9d, 4
    call sum8
    nop
    add  rsp, 72
    ret
```

</TabItem>
</Tabs>

Two styles show here. System V callers often `push` stack arguments; Windows code allocates the
whole outgoing area once in the prologue and writes arguments with `mov`, because the prologue and
epilogue must be simple enough to describe in unwind data (next section). Inside `sum8` the Windows
build reads arguments 5 to 8 from `[rsp+40]` through `[rsp+64]`.

## More registers are preserved

| | System V | Windows x64 |
|---|---|---|
| Callee-saved (non-volatile) | `rbx`, `rbp`, `r12`-`r15`, `rsp` | `rbx`, `rbp`, `rdi`, `rsi`, `rsp`, `r12`-`r15`, **`xmm6`-`xmm15`** |
| Caller-saved (volatile) | `rax`, `rcx`, `rdx`, `rsi`, `rdi`, `r8`-`r11`, all `xmm` | `rax`, `rcx`, `rdx`, `r8`-`r11`, `xmm0`-`xmm5` |

`rdi` and `rsi` switch sides: argument registers on System V, preserved on Windows. The
`keep` function from the System V page shows it. Clang chooses `rsi` to hold the value across the
call and saves it, and also reserves shadow space for `helper`:

```nasm title="keep.c, clang 21.1 -O2 --target=x86_64-pc-windows-msvc"
keep:
    push rsi                  ; rsi is non-volatile on Windows
    sub  rsp, 32              ; shadow space for the call below
    lea  rsi, [rcx + 2*rcx]   ; kept = x * 3; x arrived in rcx
    call helper               ; x is still in rcx as helper's argument
    add  rax, rsi
    add  rsp, 32
    pop  rsi
    ret
```

## Prologues must be describable

Windows unwinds the stack for exceptions from static tables (`.pdata` and `.xdata`) rather than by
following frame pointers. Every function that changes a non-volatile register or `rsp` needs that
unwind data, and its prologue and epilogue must follow a restricted shape. Microsoft also requires
`rsp` to stay 16-byte aligned everywhere outside prologues and epilogues, except in leaf functions.
The convention defines no red zone: a function moves `rsp` before storing locals.

## Other differences

- **Structs:** a struct or union of 1, 2, 4 or 8 bytes is passed like an integer of that size; any
  other size is passed as a pointer to a caller-made copy. System V instead splits structs up to
  16 bytes across registers.
- **Large return values:** the caller passes a hidden pointer in `rcx`, shifting every other argument
  one slot right; the callee returns the pointer in `rax`.
- **Variadic functions:** a floating-point argument is passed in both its `xmm` slot and the matching
  integer register, so a callee that reads its arguments through `va_arg` finds them in integer
  registers.

## Pitfalls

- **Reusing System V assembly on Windows.** Arguments read from `rdi`/`rsi` are garbage, and
  clobbering `rdi`/`rsi`/`xmm6`+ corrupts the caller. Nothing warns you.
- **Forgetting the shadow space** when calling from hand-written assembly. The callee may write its
  home slots over your data.
- **Expecting `[rsp+8]` to be the fifth argument.** It is the first home slot; argument 5 is at
  `[rsp+40]`.
- **Counting slots like System V.** `f(int, double, int)` passes the second `int` in `r8`, not `rdx`.
- **Cross-compilers mixing conventions.** GCC and Clang support `__attribute__((ms_abi))` and
  `sysv_abi` on individual functions; calls across the two need the attribute on the declaration.

## Recall

<Arrange title="Windows x64: match each item to where it goes" slots={["Argument 1, an integer", "Argument 2, a double", "Argument 5, on entry", "Preserved here but argument registers on System V", "Reserved by the caller before every call"]} items={["rcx", "xmm1", "[rsp+40]", "rdi and rsi", "32 bytes of shadow space"]} />

<Recall
  invariant="Windows: args 1-4 in rcx/rdx/r8/r9 or xmm0-3 by position, 32-byte shadow space, rdi/rsi/xmm6-15 preserved, no red zone."
  costs={[["First stack argument", "[rsp+40] on entry (System V: [rsp+8])"], ["Shadow space", "reserved by the caller for every call"], ["Unwind data", "required for every non-leaf function"]]}
  reachFor="Reading Windows binaries or crash dumps, or porting assembly between Linux and Windows."
  trap="Assuming one x86-64 convention. The same instructions mean different arguments on Windows and Linux." />

## References

- Microsoft, [x64 calling convention](https://learn.microsoft.com/en-us/cpp/build/x64-calling-convention): parameter passing, shadow space, volatile and non-volatile registers, return values, varargs, alignment and unwindability.
- Microsoft, [x64 prolog and epilog](https://learn.microsoft.com/en-us/cpp/build/prolog-and-epilog): the restricted prologue shape.
- Listings: Clang 21.1.8 `-O2 -S -masm=intel --target=x86_64-pc-windows-msvc`; GCC 15.2.0 `-O2 -masm=intel -fno-asynchronous-unwind-tables -fcf-protection=none` for x86-64 Linux.

## Related Pages

- [The System V AMD64 Calling Convention](./system-v-amd64-abi.md): the convention this page is contrasted with.
- [Calling Conventions (C++)](../../../programming/cpp/04-functions-and-call-mechanics/calling-conventions.md): classes, `this`, and the 32-bit convention keywords.
