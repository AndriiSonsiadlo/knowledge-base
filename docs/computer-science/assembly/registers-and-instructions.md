---
id: registers-and-instructions
title: x86-64 Registers and Instructions
sidebar_label: Registers & Instructions
sidebar_position: 1
tags: [computer-science, assembly, low-level, x86-64, registers]
---

# x86-64 Registers and Instructions

A C function can declare as many variables as it likes. The CPU that runs it has sixteen
general-purpose registers, one instruction pointer, and one flags register. Everything the program
does is expressed as short instructions that move values between those registers and memory,
compute on them, and decide which instruction runs next. Assembly language is the readable spelling
of those instructions.

This page teaches the vocabulary you need to read any x86-64 listing: where assembly comes from,
the registers and their confusing sub-register names, the four kinds of instruction, how a
comparison turns into a branch, and how one operand can describe an array element.

**Prerequisites:** [Instruction Set Architecture](../cpu-architecture/instruction-set-architecture.md)
(what an ISA fixes, opcodes and operands) and [Integers and Two's Complement](../data-representation/integers-and-twos-complement.md)
(signed and unsigned readings of the same bits).

## From source to machine code

Assembly sits between the compiler and the binary. You can stop the toolchain at any stage and look.

<Diagram flow title="Where assembly appears in a build" accent="blue" caption="gcc runs all four steps by default. -S stops after the compiler; objdump -d reads machine code back as assembly.">
  <DiagramRow>
    <DiagramNode icon="file-text" title="Source">`add.c`</DiagramNode>
    <DiagramArrow direction="right" label="compiler (-S)" />
    <DiagramNode icon="braces" title="Assembly" accent>`add.s`, text</DiagramNode>
    <DiagramArrow direction="right" label="assembler" />
    <DiagramNode icon="binary" title="Object file">`add.o`, machine code</DiagramNode>
    <DiagramArrow direction="right" label="linker" />
    <DiagramNode icon="package" title="Executable">`a.out`</DiagramNode>
  </DiagramRow>
</Diagram>

```bash
gcc -O2 -S -masm=intel add.c -o add.s                      # what the compiler wrote
gcc -O2 -c add.c && objdump -d -M intel --no-show-raw-insn add.o   # what the bytes decode to
```

The two views show the same instructions. The `.s` file still has labels and assembler directives
(lines starting with `.`); the disassembly has addresses and nothing else.
[Reading Disassembly](./reading-disassembly/tools-and-setup.md) covers the tools in detail.

## The register file

x86-64 has 16 **general-purpose registers** (GPRs), each 64 bits wide: `rax`, `rbx`, `rcx`, `rdx`,
`rsi`, `rdi`, `rbp`, `rsp` and `r8` to `r15`. The first eight keep names inherited from 16-bit and
32-bit x86; AMD added the numbered eight when it extended the ISA to 64 bits. Two more registers are
not general purpose but appear constantly:

- **`rip`**, the instruction pointer: the address of the next instruction. Only jumps, calls and
  returns change it directly.
- **`rflags`**, the flags register: single-bit results of the last arithmetic or comparison, read by
  conditional jumps.

`rsp` is general purpose in the encoding but has one job in practice: it points at the top of the
stack, which [The Call Stack](./calling-conventions/the-call-stack.md) explains. Which registers
carry arguments and which a function must preserve is not an ISA rule but a calling-convention
rule; [System V AMD64 ABI](./calling-conventions/system-v-amd64-abi.md) lists them.

### Sub-registers are views, not registers

Each GPR can be named at four widths. `eax`, `ax`, `al` and `ah` are not separate registers: they are
narrower windows onto the low bits of `rax`. The names record history: 16-bit `ax` on the 8086,
32-bit "extended" `eax` on the 80386, 64-bit `rax` on x86-64.

| 64-bit | 32-bit | 16-bit | 8-bit |
|---|---|---|---|
| `rax` `rbx` `rcx` `rdx` | `eax` `ebx` `ecx` `edx` | `ax` `bx` `cx` `dx` | `al` `bl` `cl` `dl`, plus `ah` `bh` `ch` `dh` (bits 8 to 15) |
| `rsi` `rdi` `rbp` `rsp` | `esi` `edi` `ebp` `esp` | `si` `di` `bp` `sp` | `sil` `dil` `bpl` `spl` |
| `r8` to `r15` | `r8d` to `r15d` | `r8w` to `r15w` | `r8b` to `r15b` |

Writing a narrow view has a rule that surprises everyone once (Intel SDM Vol. 1, section 3.4.1.1):

- A **32-bit write zero-extends**: `mov eax, ...` clears bits 32 to 63 of `rax`.
- An **8-bit or 16-bit write merges**: `mov al, ...` changes only those bits and leaves the other
  56 untouched.

Try it. The register starts as `0x1122334455667788`; pick a destination and see which bytes the
write replaces, keeps, or clears.

<Simulator title="Writing part of rax" accent="violet" params={[
  { id: "dst", label: "Destination", value: "al", options: [
    { value: "al", label: "mov al, 0xAA" }, { value: "ah", label: "mov ah, 0xAA" },
    { value: "ax", label: "mov ax, 0xAAAA" }, { value: "eax", label: "mov eax, 0xAAAAAAAA" },
    { value: "rax", label: "mov rax, 0xAAAAAAAAAAAAAAAA" },
  ] },
]}>
  {({ dst }) => {
    const before = ["11", "22", "33", "44", "55", "66", "77", "88"];
    const written = { al: [7], ah: [6], ax: [6, 7], eax: [4, 5, 6, 7], rax: [0, 1, 2, 3, 4, 5, 6, 7] }[dst];
    const zeroed = dst === "eax" ? [0, 1, 2, 3] : [];
    const after = before.map((b, k) => (written.includes(k) ? "AA" : zeroed.includes(k) ? "00" : b));
    const rule = dst === "eax" ? "A 32-bit write zero-extends: the upper four bytes become 00." : dst === "rax" ? "A 64-bit write replaces the whole register." : "An 8- or 16-bit write merges: every byte outside the destination keeps its old value.";
    return (
      <div>
        <ol className="kb-tr__track" aria-label="rax bytes after the write, most significant first">
          {after.map((b, k) => (
            <li key={k} className={`kb-tr__cell ${written.includes(k) ? "kb-tr__cell--active" : zeroed.includes(k) ? "kb-tr__cell--done" : "kb-tr__cell--live"}`}>
              <span className="kb-tr__value">{b}</span>
              <span className="kb-tr__index">{56 - 8 * k}</span>
              <span className="kb-tr__mark">{written.includes(k) ? "new" : zeroed.includes(k) ? "zeroed" : ""}</span>
            </li>
          ))}
        </ol>
        <div className="kb-sim__big">rax = 0x{after.join("")}</div>
        <p className="kb-sim__note">{rule} The numbers under each byte are its lowest bit index.</p>
      </div>
    );
  }}
</Simulator>

The results match a real run: a C program that loads `0x1122334455667788` into `rax` and executes
each `mov` through inline assembly (GCC 15.2, x86-64 Linux) prints `0x11223344556677aa`,
`0x112233445566aa88`, `0x112233445566aaaa` and `0x00000000aaaaaaaa`.

The zero-extension rule is why compilers love 32-bit instructions. Converting an `unsigned int`
argument to 64 bits costs nothing:

```nasm title="widen.c, gcc 15.2 -O2 -masm=intel, x86-64 Linux"
; unsigned long widen(unsigned int x) { return (unsigned long)x + 1; }
widen:
    mov  eax, edi      ; 32-bit copy: upper half of rax is now zero
    add  rax, 1        ; 64-bit add
    ret
; long sign_widen(int x) { return (long)x + 1; }   -- signed needs a real instruction
sign_widen:
    movsxd rax, edi    ; sign-extend 32 -> 64 bits
    add  rax, 1
    ret
```

## Four kinds of instruction

Almost every instruction in a listing belongs to one of four groups:

| Group | Common mnemonics | What it does |
|---|---|---|
| **Data movement** | `mov`, `movzx`, `movsx`, `lea`, `push`, `pop` | Copy values between registers, memory and the stack |
| **Arithmetic and logic** | `add`, `sub`, `imul`, `idiv`, `and`, `or`, `xor`, `shl`, `shr`, `sar` | Compute a result and set flags as a side effect |
| **Comparison** | `cmp`, `test` | Compute only to set flags; the result is thrown away |
| **Control flow** | `jmp`, `jcc` (`je`, `jl`, `jb`, ...), `call`, `ret` | Choose the next instruction |

An instruction is a **mnemonic** followed by operands. In Intel syntax, the one used on this site,
the destination comes first: `add rax, rbx` means `rax = rax + rbx`. An **immediate** is a constant
encoded in the instruction itself, like the `1` in `add rax, 1`.

### Two spellings of the same instruction

GCC and `objdump` print **AT&T syntax** unless asked for Intel (`-masm=intel`, `-M intel`). The
instructions are identical; only the spelling differs, and the operand order is reversed:

| | Intel | AT&T |
|---|---|---|
| Operand order | `mov eax, edi` (destination first) | `movl %edi, %eax` (source first) |
| Registers, immediates | `eax`, `5` | `%eax`, `$5` |
| Operand size | From the register, or `DWORD PTR` | Suffix: `b` 8, `w` 16, `l` 32, `q` 64 bits |
| Memory operand | `[rdi+rsi*4+8]` | `8(%rdi,%rsi,4)` |

GCC 15.2 at `-O2` compiles `int f(int x) { return x + 1; }` to `leal 1(%rdi), %eax` by default and
`lea eax, [rdi+1]` with `-masm=intel`. Check which syntax you are reading before reasoning about
operand order: `cmp` and `sub` read backwards in the other one.

## Flags: how a comparison becomes a decision

There is no instruction that says "if `a < b` jump". Instead, `cmp a, b` computes `a - b`, throws the
difference away, and records four facts about it in `rflags`:

| Flag | Set when | Meaning for `cmp a, b` |
|---|---|---|
| **ZF** (zero) | the result is 0 | `a == b` |
| **SF** (sign) | the result's top bit is 1 | the difference looks negative |
| **CF** (carry) | the subtraction borrowed | `a < b` as **unsigned** numbers |
| **OF** (overflow) | the signed result did not fit | SF is lying about the sign |

A **conditional jump** (`jcc`) then tests a combination of flags. The same bits give different
answers depending on whether the compiler treats them as signed (`jl`, `jg`: built from SF, OF, ZF) or
unsigned (`jb`, `ja`: built from CF, ZF). The condition table is in Intel SDM Vol. 1, Appendix B.

Set two 8-bit operands for `cmp al, bl` and watch the flags and the jumps. Start with the default:
`0xF0` is 240 unsigned but -16 signed, so `jl` and `jb` disagree.

<Simulator title="cmp al, bl: flags and conditional jumps" accent="blue" params={[
  { id: "a", label: "al", kind: "bits", width: 8, value: 0xF0 },
  { id: "b", label: "bl", kind: "bits", width: 8, value: 0x10 },
]}>
  {({ a, b }) => {
    const r = (a - b) & 255;
    const s = (v) => (v > 127 ? v - 256 : v);
    const ZF = r === 0, SF = r > 127, CF = a < b, OF = ((a ^ b) & (a ^ r) & 128) !== 0;
    const jumps = [
      ["je", "equal", ZF], ["jl", "less, signed", SF !== OF], ["jg", "greater, signed", !ZF && SF === OF],
      ["jb", "below, unsigned", CF], ["ja", "above, unsigned", !CF && !ZF],
    ];
    return (
      <div>
        <p className="kb-sim__note">al = {a} unsigned / {s(a)} signed; bl = {b} unsigned / {s(b)} signed; al - bl = 0x{r.toString(16).toUpperCase().padStart(2, "0")}</p>
        <SimBars items={[
          { label: "ZF", value: ZF ? 1 : 0, max: 1, highlight: ZF, format: (v) => String(v) },
          { label: "SF", value: SF ? 1 : 0, max: 1, highlight: SF, format: (v) => String(v) },
          { label: "CF", value: CF ? 1 : 0, max: 1, highlight: CF, format: (v) => String(v) },
          { label: "OF", value: OF ? 1 : 0, max: 1, highlight: OF, format: (v) => String(v) },
        ]} />
        <SimBars items={jumps.map(([j, what, t]) => ({ label: `${j} (${what})`, value: t ? 1 : 0, max: 1, highlight: t, format: (v) => (v ? "taken" : "not taken") }))} />
      </div>
    );
  }}
</Simulator>

The compiler picks the jump from the C type. GCC 15.2 `-O2` compiles `a < b` on `int` to
`cmp edi, esi` then `setl al`, and on `unsigned` to `cmp edi, esi` then `setb al` (`setcc` writes the
condition as 0 or 1 instead of jumping). Reading which condition code a listing uses tells you the
signedness of the source variable.

## Addressing modes: one operand, one array element

A memory operand can combine four parts in one instruction:

```text
[ base + index * scale + displacement ]      scale is 1, 2, 4 or 8
```

That shape exists because it is exactly what `a[i]` needs: `base` holds the array address, `index`
holds `i`, `scale` is the element size, and `displacement` is a constant offset such as a struct
field or a constant added to the index.

```nasm title="get.c, gcc 15.2 -O2 -masm=intel"
; int get(int *a, long i) { return a[i + 2]; }
get:
    mov  eax, DWORD PTR [rdi+rsi*4+8]   ; a in rdi, i in rsi; +2 elements = +8 bytes
    ret
```

The `+ 2` in the source did not become an `add`: it became the displacement `8` (two 4-byte `int`s).
`DWORD PTR` says the load is 4 bytes, since a memory operand alone has no size.

**`lea`** (load effective address) computes the same address expression but stores the address
itself instead of loading from it. It never touches memory, so compilers use it as a free
add-and-multiply:

```nasm title="scale3.c, gcc 15.2 -O2 -masm=intel"
; long scale3(long x) { return x * 3; }
scale3:
    lea  rax, [rdi+rdi*2]     ; rax = x + x*2, no memory access, flags untouched
    ret
```

## Pitfalls

- **Reading `rax` after writing `al`.** The upper 56 bits are whatever was there before. Compilers
  clear the register first (`xor eax, eax` before `setl al` above); hand-written code must too.
- **Treating `eax` and `rax` as two variables.** They are one register. A listing that writes `eax`
  and then reads `rax` is using the zero-extension rule, not a different value.
- **Assuming `lea` reads memory.** The brackets in `lea` are arithmetic. `lea rax, [rdi+8]` is
  `rax = rdi + 8`; nothing is loaded.
- **Ignoring signedness in jumps.** `jl` versus `jb` is the only trace of `int` versus `unsigned` left
  in the binary. Mixing them up misreads every bounds check.
- **Assuming flags survive.** Almost every arithmetic instruction overwrites them. A `jcc` reads the
  flags of the closest flag-setting instruction before it, not of the `cmp` you have in mind.
- **High-byte registers with REX.** `ah`, `bh`, `ch`, `dh` cannot be encoded in an instruction that
  also has a REX prefix (needed for `r8` to `r15`, `sil`, `dil` and 64-bit operands), per Intel SDM
  Vol. 1, section 3.4.1.1. Assemblers reject `mov ah, r8b`.

On AArch64 the picture differs in two ways worth knowing: 31 general registers (`x0`-`x30`, with
32-bit views `w0`-`w30`, where a 32-bit write also zero-extends), and no arithmetic on memory
operands. The [ISA page](../cpu-architecture/instruction-set-architecture.md) compares the two.

## Recall

<Arrange title="Match each C function to its gcc -O2 code" slots={["(unsigned long)x + 1", "(long)x + 1", "a[i + 2]", "x * 3", "a < b (int)"]} items={["mov eax, edi; add rax, 1", "movsxd rax, edi; add rax, 1", "mov eax, [rdi+rsi*4+8]", "lea rax, [rdi+rdi*2]", "cmp edi, esi; setl al"]} />

<Recall
  invariant="16 GPRs plus rip and rflags. eax/ax/al are views of rax: 32-bit writes zero the upper half, 8/16-bit writes merge."
  costs={[["cmp then jcc", "flags carry the decision; signed jumps read SF/OF, unsigned read CF"], ["[base+index*scale+disp]", "one operand addresses a[i] or s.field"], ["lea", "address arithmetic, no memory access"]]}
  reachFor="Decoding any x86-64 listing: identify the group of each instruction, the width of each operand, and the signedness of each jump."
  trap="Writing al or ax and then reading rax: the other bits are stale. Only 32-bit writes clear the upper half." />

## References

- Intel, [64 and IA-32 Architectures Software Developer's Manuals](https://www.intel.com/content/www/us/en/developer/articles/technical/intel-sdm.html): Vol. 1 section 3.4.1.1 (general-purpose registers in 64-bit mode, zero-extension, REX and `ah`), section 3.7.5 (memory operand addressing), Appendix B (condition codes); Vol. 2 entries for `CMP`, `Jcc`, `SETcc`, `LEA`.
- AMD, [AMD64 Architecture Programmer's Manual, Volume 1: Application Programming](https://www.amd.com/content/dam/amd/en/documents/processor-tech-docs/programmer-references/24592.pdf): the same register model from the vendor that defined x86-64.
- Listings on this page: GCC 15.2.0 (Ubuntu 15.2.0-16ubuntu1), `-O2 -S -masm=intel -fno-asynchronous-unwind-tables -fcf-protection=none` (the last two remove unwind directives and the `endbr64` marker), target x86-64 Linux. The partial-write results come from running the inline-assembly test described above.

## Related Pages

- [The Call Stack](./calling-conventions/the-call-stack.md): what `rsp`, `push`, `pop`, `call` and `ret` do to memory.
- [Recognising Control Flow](./reading-disassembly/recognising-control-flow.md): `cmp` and `jcc` assembled into `if`, loops and `switch`.
- [Instruction Set Architecture](../cpu-architecture/instruction-set-architecture.md): how these instructions are encoded as bytes.
