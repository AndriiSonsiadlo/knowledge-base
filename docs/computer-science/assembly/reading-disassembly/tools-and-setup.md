---
id: tools-and-setup
title: Disassembly Tools and Setup
sidebar_label: Tools and Setup
sidebar_position: 1
tags: [computer-science, assembly, low-level, x86-64, disassembly, debugging, objdump]
---

# Disassembly Tools and Setup

Sooner or later you hold a binary and need to know what it does: a crash address in a library you
did not build, a hot loop the profiler points at, a question about whether the compiler really
vectorised something. Source code answers what the programmer asked for; the machine code answers
what the CPU will actually run. A **disassembler** turns machine code back into assembly text so you
can read it.

This page sets up the tools and teaches you to control what they show. The next two pages teach the
shapes to look for: [control flow](./recognising-control-flow.md) and
[calls and frames](./recognising-calls-and-frames.md).

**Prerequisites:** [x86-64 Registers and Instructions](../registers-and-instructions.md) and
[The Call Stack](../calling-conventions/the-call-stack.md).

## What a disassembler can and cannot recover

<Diagram title="Three ways to see the instructions" accent="blue" caption="All three show the same instructions. Only the binary's symbol table and optional debug information (-g) carry names and line numbers back.">
  <DiagramNode icon="file-text" title="source.c" />
  <DiagramArrow label="compile" />
  <DiagramRow>
    <DiagramNode icon="braces" title="gcc -S">Assembly text from the compiler, with labels and directives.</DiagramNode>
    <DiagramNode icon="binary" title="objdump -d" accent>Decodes the bytes of an object file or executable.</DiagramNode>
    <DiagramNode icon="bug" title="gdb disassemble">Decodes the code of a running or crashed process.</DiagramNode>
  </DiagramRow>
</Diagram>

A disassembler decodes each instruction's bytes back to its mnemonic, reversing the encoding described
in [Instruction Set Architecture](../../cpu-architecture/instruction-set-architecture.md). What it
can print is limited to what the file contains:

| Recovered | Lost unless built with `-g` | Lost for good |
|---|---|---|
| Every instruction and its address | Source lines, local variable names and types | Comments, macro names, the original statement order after optimisation |
| Function and global names, from the symbol table (unless stripped) | Which register holds which variable at each point | Inlined functions as separate units |

A **stripped** binary (`strip`, or most release packages) has no symbol table: functions appear only
as addresses. Debug information can live in a separate file, which is how distributions ship
"debug symbol" packages.

## objdump: the four switches that matter

`objdump` comes with GNU binutils. `-d` disassembles the executable sections. Four more options
change what you see. Toggle them on a real object file: `scale.c` containing
`int scale(int x, int y) { return x * 4 + y; }`, compiled with `gcc -O2 -g -c` (GCC 15.2, binutils
2.46).

<Simulator title="objdump options, real output" accent="green" params={[
  { id: "syn", label: "Syntax", value: "intel", options: [{ value: "att", label: "AT&T (default)" }, { value: "intel", label: "Intel (-M intel)" }] },
  { id: "raw", label: "Instruction bytes", value: 1, options: [{ value: 1, label: "shown (default)" }, { value: 0, label: "hidden (--no-show-raw-insn)" }] },
  { id: "src", label: "Source lines", value: 0, options: [{ value: 0, label: "off" }, { value: 1, label: "interleaved (-S, needs -g)" }] },
]}>
  {({ syn, raw, src }) => {
    const OUT = {"att-1-0": "0000000000000000 <scale>:\n   0:  f3 0f 1e fa            endbr64\n   4:  8d 04 be               lea    (%rsi,%rdi,4),%eax\n   7:  c3                     ret", "att-1-1": "0000000000000000 <scale>:\nint scale(int x, int y) {\n   0:  f3 0f 1e fa            endbr64\n    return x * 4 + y;\n   4:  8d 04 be               lea    (%rsi,%rdi,4),%eax\n}\n   7:  c3                     ret", "att-0-0": "0000000000000000 <scale>:\n   0:  endbr64\n   4:  lea    (%rsi,%rdi,4),%eax\n   7:  ret", "att-0-1": "0000000000000000 <scale>:\nint scale(int x, int y) {\n   0:  endbr64\n    return x * 4 + y;\n   4:  lea    (%rsi,%rdi,4),%eax\n}\n   7:  ret", "intel-1-0": "0000000000000000 <scale>:\n   0:  f3 0f 1e fa            endbr64\n   4:  8d 04 be               lea    eax,[rsi+rdi*4]\n   7:  c3                     ret", "intel-1-1": "0000000000000000 <scale>:\nint scale(int x, int y) {\n   0:  f3 0f 1e fa            endbr64\n    return x * 4 + y;\n   4:  8d 04 be               lea    eax,[rsi+rdi*4]\n}\n   7:  c3                     ret", "intel-0-0": "0000000000000000 <scale>:\n   0:  endbr64\n   4:  lea    eax,[rsi+rdi*4]\n   7:  ret", "intel-0-1": "0000000000000000 <scale>:\nint scale(int x, int y) {\n   0:  endbr64\n    return x * 4 + y;\n   4:  lea    eax,[rsi+rdi*4]\n}\n   7:  ret"};
    const cmd = ["objdump -d", syn === "intel" ? "-M intel" : "", raw ? "" : "--no-show-raw-insn", src ? "-S" : "", "scale.o"].filter(Boolean).join(" ");
    return (
      <div>
        <p className="kb-sim__note">$ {cmd}</p>
        <pre style={{ margin: 0, overflowX: "auto", fontSize: "0.8rem" }}><code>{OUT[`${syn}-${raw}-${src}`]}</code></pre>
      </div>
    );
  }}
</Simulator>

Reading a line: `4:` is the offset (or address, in a linked executable), `8d 04 be` the instruction's
bytes, then the decoded instruction. The whole function is three instructions: `endbr64` (a marker
for Intel's control-flow enforcement, added because Ubuntu's GCC enables `-fcf-protection` by
default), one `lea` doing `y + x*4`, and `ret`.

Other options you will reach for:

| Option | Use |
|---|---|
| `--disassemble=NAME` | Only the function `NAME` |
| `-r` | Show relocations: which symbol a not-yet-linked `call` refers to |
| `-C` | Demangle C++ names (`_Z5scaleii` becomes `scale(int, int)`) |
| `--visualize-jumps` | Draw ASCII arrows for jumps inside a function |
| `-j .text` | Limit to one section |

## gcc -S and Compiler Explorer

When you have the source, asking the compiler is often simpler:

```bash
gcc -O2 -S -masm=intel -fno-asynchronous-unwind-tables scale.c -o scale.s
```

The `.s` file has the same instructions plus assembler directives (lines starting with `.`) and
local labels such as `.L3` instead of addresses. `-fno-asynchronous-unwind-tables` removes the
`.cfi_*` unwind directives that otherwise fill half the file.

[Compiler Explorer](https://godbolt.org) does this in a browser for many compilers and targets,
colour-linking each source line to its instructions. It is the fastest way to compare flags or
compilers, and the C++ section's
[Reading Assembly Output](../../../programming/cpp/14-debugging-and-profiling/07-reading-assembly.md)
page covers using it for C++ code.

In a debugger, GDB's `disassemble` (with `/s` for source lines) and `x/10i $pc` show the code
around the current instruction of a live or crashed process, and `layout asm` keeps a listing on
screen while you step.

## Pick the optimisation level on purpose

The same source looks completely different at `-O0` and `-O2`. Read `-O0` to learn what each
statement does; read `-O2` because that is what ships.

<Tabs groupId="opt">
<TabItem value="o0" label="-O0">

```nasm title="scale.c, gcc 15.2 -O0, objdump -d -M intel --no-show-raw-insn"
 0: endbr64
 4: push   rbp
 5: mov    rbp,rsp
 8: mov    DWORD PTR [rbp-0x4],edi    ; x spilled to the stack
 b: mov    DWORD PTR [rbp-0x8],esi    ; y spilled
 e: mov    eax,DWORD PTR [rbp-0x4]
11: lea    edx,[rax*4+0x0]            ; x * 4
18: mov    eax,DWORD PTR [rbp-0x8]
1b: add    eax,edx                    ; + y
1d: pop    rbp
1e: ret
```

</TabItem>
<TabItem value="o2" label="-O2">

```nasm title="scale.c, gcc 15.2 -O2, objdump -d -M intel --no-show-raw-insn"
0: endbr64
4: lea    eax,[rsi+rdi*4]             ; y + x * 4, in one instruction
7: ret
```

</TabItem>
</Tabs>

| | `-O0` | `-O2` |
|---|---|---|
| Variables | Each one has a stack slot at `[rbp-N]` | Kept in registers; may not exist at all |
| Frame | Always `push rbp` / `mov rbp, rsp` | Often none |
| Statement order | Follows the source | Interleaved and reordered |
| Small `if` | Compare and jump | Often branchless (`cmov`, `setcc`) |
| Small called functions | Real `call` | Often inlined: no `call` at all |

## Pitfalls

- **Addresses in a `.o` file are not final.** In an unlinked object, a call to another function
  shows as `call` to the very next instruction, because the target is filled in by the linker.
  Add `-r` to see the relocation (`R_X86_64_PLT32 lookup-0x4`) naming the real target.
- **Padding is not code.** Between functions you will see `nop`, `nop DWORD PTR [rax+0x0]` and
  `data16 cs nop ...`: multi-byte no-ops that align the next function or loop start.
- **Linear disassembly can desynchronise.** x86-64 instructions are 1 to 15 bytes long, so a
  disassembler that starts decoding in the middle of an instruction, or on data mixed into code,
  prints plausible-looking garbage until it happens to realign. Tools such as Ghidra and IDA follow
  control flow to avoid this; `objdump` does not.
- **AT&T versus Intel.** `objdump` and GCC default to AT&T (source first). Check the syntax before
  reading `cmp` or `sub`; [Registers and Instructions](../registers-and-instructions.md) has the table.
- **Debug info at `-O2` is approximate.** `-S` interleaving still works, but lines appear out of
  order or repeated, because the instructions really were reordered.

## Recall

<Arrange title="Match the need to the tool or flag" slots={["Intel syntax in objdump", "See which symbol an unlinked call targets", "Source lines next to instructions", "Compiler output with labels, not addresses", "Code around the crash point of a live process"]} items={["-M intel", "objdump -r", "-g at compile time, then objdump -S", "gcc -S", "gdb x/10i $pc"]} />

<Recall
  invariant="A disassembler recovers instructions and symbol names; source lines and variable names need -g; comments and original order are gone."
  costs={[["-O0 listing", "literal, every variable on the stack"], ["-O2 listing", "short, reordered, inlined"], ["Unlinked .o", "call targets only visible via -r"]]}
  reachFor="Any time the question is what the CPU actually runs: crash addresses, hot loops, compiler behaviour."
  trap="Reading an AT&T listing as Intel, or a .o file's call-to-next-instruction as a real target." />

## References

- GNU Binutils, [objdump](https://sourceware.org/binutils/docs/binutils/objdump.html): all options above.
- GDB, [Machine Code](https://sourceware.org/gdb/current/onlinedocs/gdb/Machine-Code.html): `disassemble` and its modifiers.
- Intel SDM Vol. 2, chapter 2: the 15-byte maximum instruction length.
- Listings: GCC 15.2.0 and binutils 2.46 on x86-64 Linux, flags stated with each listing.

## Related Pages

- [Recognising Control Flow](./recognising-control-flow.md): what `if`, loops and `switch` look like once disassembled.
- [Reading Assembly Output (C++)](../../../programming/cpp/14-debugging-and-profiling/07-reading-assembly.md): C++-specific views such as name mangling and templates.
