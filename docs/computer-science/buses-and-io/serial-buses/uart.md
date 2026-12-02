---
id: uart
title: UART
sidebar_label: UART
sidebar_position: 1
tags: [computer-science, buses-and-io, serial, uart]
---

# UART

Two chips on a board need to exchange bytes, and you can spare only one wire per direction. There is
no room for a clock line, so the receiver cannot be told when each bit starts. A **UART**
(Universal Asynchronous Receiver/Transmitter) solves this with an agreement made in advance: both
ends run at the same bit rate, and every byte is wrapped in a start bit and a stop bit so the
receiver can find its beginning. It is the simplest serial link there is, and it is still the
standard debug console on routers, single-board computers and microcontrollers.

**Prerequisites:** [Binary and bits](../../data-representation/basics.md) (a byte as eight bits).
Where UART sits among the other buses: [System Interconnects](../system-interconnects.md).

## The mental model: a frame on an idle-high line

A UART link is **point-to-point**: exactly two devices, and each one's TX pin wired to the other's
RX pin, plus a shared ground. Both directions work at once (full duplex) because they use separate
wires.

<Diagram title="One UART link" accent="blue" caption="TX of each side goes to RX of the other. No clock wire: timing comes from the agreed baud rate.">
  <DiagramRow>
    <DiagramNode icon="cpu" title="Microcontroller">TX, RX, GND</DiagramNode>
    <DiagramArrow direction="right" label="TX to RX" />
    <DiagramNode icon="terminal" title="USB serial adapter" accent>RX, TX, GND</DiagramNode>
  </DiagramRow>
</Diagram>

When nothing is being sent the line rests **high** (logic 1, called *mark*). A byte travels as a
**frame**:

1. **Start bit**: the line drops low for one bit time. The falling edge tells the receiver "a frame
   begins now".
2. **Data bits**: 5 to 8 bits, **least significant bit first**.
3. **Parity bit** (optional): even or odd parity over the data bits, for single-bit error detection.
4. **Stop bit(s)**: one or two bit times of high, so the next start bit always has an edge to fall
   from.

The settings are written as a shorthand: **8N1** means 8 data bits, no parity, 1 stop bit, the
usual default. **Baud** is the number of symbols per second on the line; for a UART each symbol is
one bit, so 115200 baud means one bit every 1/115200 s, about 8.68 µs.

Here is the letter `A` (`0x41`, binary `0100 0001`) sent as 8N1. Note that bit 0 goes first:

```wavedrom title="UART frame for 0x41 ('A'), 8N1" alt="Timing diagram of a UART line: idle high, start bit low, data bits 1 0 0 0 0 0 1 0 (bit 0 first), stop bit high, then idle"
{ signal: [
  { name: "TX line", wave: "1010....101." },
  { name: "field",   wave: "x3444444445x", data: ["start", "b0=1", "b1", "b2", "b3", "b4", "b5", "b6=1", "b7", "stop"] }
] }
```

## Build a frame

Set the format and the byte, and read the waveform the transmitter puts on the wire. The cost of
framing is visible in the numbers: every 8 data bits carry at least 2 bits of overhead.

<Simulator title="UART frame builder" accent="blue" caption="Frame bits = 1 start + data bits + parity (0 or 1) + stop bits. Byte time = frame bits / baud. Throughput = baud / frame bits, assuming frames are sent back to back with no idle gap." params={[
  { id: "byte", label: "Byte to send", kind: "bits", width: 8, value: 65 },
  { id: "baud", label: "Baud rate", value: 115200, options: [{ value: 9600, label: "9600" }, { value: 115200, label: "115200" }, { value: 1000000, label: "1000000" }] },
  { id: "data", label: "Data bits", min: 5, max: 8, value: 8 },
  { id: "parity", label: "Parity", value: "none", options: [{ value: "none", label: "None (N)" }, { value: "even", label: "Even (E)" }, { value: "odd", label: "Odd (O)" }] },
  { id: "stop", label: "Stop bits", min: 1, max: 2, value: 1 },
]}>
  {({ byte, baud, data, parity, stop }) => {
    const bits = [{ l: "idle", v: 1, f: false }, { l: "start", v: 0, f: true }];
    let ones = 0;
    for (let i = 0; i < data; i++) { const b = (byte >> i) & 1; ones += b; bits.push({ l: `b${i}`, v: b, f: true }); }
    if (parity !== "none") bits.push({ l: "par", v: parity === "even" ? ones % 2 : 1 - (ones % 2), f: true });
    for (let i = 0; i < stop; i++) bits.push({ l: "stop", v: 1, f: true });
    bits.push({ l: "idle", v: 1, f: false });
    const frame = bits.length - 2;
    const W = 30;
    const w = bits.length * W;
    const pts = bits.map((b, i) => { const y = b.v ? 12 : 48; return `${i * W},${y} ${(i + 1) * W},${y}`; }).join(" ");
    const code = `${data}${parity === "none" ? "N" : parity === "even" ? "E" : "O"}${stop}`;
    const lost = data < 8 && byte >> data ? ` Bits above b${data - 1} are not sent with ${data} data bits.` : "";
    return (
      <div>
        <svg viewBox={`0 0 ${w} 82`} role="img" aria-label={`UART ${code} frame: ${bits.slice(1, -1).map((b) => `${b.l} ${b.v}`).join(", ")}`} style={{ width: "100%", maxWidth: `${w}px`, display: "block" }}>
          {bits.map((b, i) => b.f ? <rect key={`r${i}`} x={i * W} y={4} width={W} height={52} fill="var(--kb-dg-accent)" opacity={b.l === "start" || b.l === "stop" || b.l === "par" ? 0.16 : 0.07} /> : null)}
          {bits.map((b, i) => <line key={`g${i}`} x1={i * W} x2={i * W} y1={4} y2={56} stroke="var(--kb-dg-stroke)" strokeDasharray="2 3" />)}
          <polyline points={pts} fill="none" stroke="var(--kb-dg-accent)" strokeWidth={2.5} />
          {bits.map((b, i) => <text key={`t${i}`} x={i * W + W / 2} y={70} textAnchor="middle" fontSize="10" fill="currentColor">{b.l}</text>)}
          {bits.map((b, i) => b.f ? <text key={`v${i}`} x={i * W + W / 2} y={34} textAnchor="middle" fontSize="11" fontWeight="700" fill="currentColor">{b.v}</text> : null)}
        </svg>
        <p className="kb-sim__big">{code}: {frame} bits per frame, {(frame / baud * 1e6).toFixed(2)} µs per byte</p>
        <SimBars items={[
          { label: "Bytes per second", value: baud / frame, max: 100000, highlight: true, format: (v) => `${Math.round(v)} B/s` },
          { label: "Data share of the frame", value: data / frame, max: 1, format: (v) => `${(v * 100).toFixed(0)}%` },
        ]} />
        <p className="kb-sim__note">Data bits are sent LSB first: b0 is bit 0 of the byte.{lost}</p>
      </div>
    );
  }}
</Simulator>

Try even parity with byte `0x41`: it has two 1 bits, so the parity bit is 0 and the total count of
ones stays even. Flip one data bit and the parity bit flips with it.

## How the receiver finds the bits

The receiver has its own clock, set to the same baud rate. It cannot see the transmitter's clock, so
it synchronises once per frame:

1. Wait for a falling edge on the idle-high line: the start of the start bit.
2. Wait half a bit time and sample again. If the line is still low, it was a real start bit and not
   a glitch.
3. Sample every full bit time after that, which lands each sample near the **middle** of a data bit,
   as far as possible from both edges.
4. Check the stop bit. If it reads low, the frame is broken: a **framing error**.

Classic UART chips such as the 16550 do this with an internal clock running at 16 times the baud
rate, counting 8 ticks to the middle of the start bit and 16 ticks per bit after that.

Because the receiver re-synchronises on every start bit, its clock only has to stay close to the
transmitter's for one frame. A mismatch accumulates bit by bit, though: if the receiver's clock is
off by a fraction *e*, the sample for bit *k* (start bit is *k* = 0) lands at (*k* + 0.5)(1 + *e*)
transmitter bit times. It still reads the right bit while that error is under half a bit.

<Simulator title="Baud-rate mismatch" accent="amber" caption="Ideal model: the receiver sees the start edge exactly and samples at the middle of each of its own bit times. Bit k is read correctly while |(k + 0.5) x e| < 0.5. Real receivers also lose up to one tick of their 16x sampling clock, so their tolerance is a little smaller." params={[
  { id: "err", label: "Receiver clock error", min: -8, max: 8, step: 0.5, value: 2, format: (v) => `${v > 0 ? "+" : ""}${v}%` },
  { id: "frame", label: "Frame length (bits incl. start and stop)", min: 7, max: 12, value: 10 },
]}>
  {({ err, frame }) => {
    const e = err / 100;
    const rows = Array.from({ length: frame }, (_, k) => ({ k, off: (k + 0.5) * e }));
    const bad = rows.find((r) => Math.abs(r.off) >= 0.5);
    const last = rows[frame - 1];
    return (
      <div>
        <SimBars items={[
          { label: "Drift at the stop-bit sample", value: Math.abs(last.off), max: 1, highlight: !!bad, format: (v) => `${v.toFixed(3)} bit` },
          { label: "Largest error this frame tolerates", value: 0.5 / (frame - 0.5), max: 0.1, format: (v) => `${(v * 100).toFixed(2)}%` },
        ]} />
        <p className="kb-sim__big">{bad ? `Bit ${bad.k} is sampled in the wrong bit time: the frame is corrupted.` : "Every sample lands inside its bit: the frame is read correctly."}</p>
      </div>
    );
  }}
</Simulator>

The second bar is the frame's own limit, 0.5 / (frame bits - 0.5): about 5.3% for a 10-bit 8N1
frame, split between the two ends. That is why two crystal-clocked devices (errors well under 1%)
never have trouble, while a microcontroller running from an uncalibrated internal RC oscillator can.
It is also why "standard" baud rates matter: a UART divides its input clock by an integer, and
some input clocks cannot hit 115200 exactly. The vendor reference manual lists the error for each
clock and divisor (see [UART in Depth](../../../embedded/05-peripherals-and-drivers/uart-in-depth.md)
for the STM32 case).

## Worked example: how long does a log line take?

A firmware prints `"temp=21.5\n"` (10 bytes) at 115200 baud, 8N1.

- Frame: 1 start + 8 data + 1 stop = 10 bits.
- One byte: 10 / 115200 s = 86.8 µs.
- Ten bytes: 868 µs, nearly a millisecond.

If the firmware waits for each byte to leave (a blocking `putchar` that polls the transmit-empty
flag), the CPU is stuck for that whole millisecond. That is why drivers queue bytes in a buffer and
let an interrupt or DMA feed the UART: see [I/O and Interrupts](../io-and-interrupts.md). At 9600
baud the same line takes 10.4 ms.

## Pitfalls

- **TX to TX.** The single most common wiring mistake: TX must go to the other side's RX. Nothing
  breaks, nothing arrives.
- **Mismatched settings.** Wrong baud rate shows up as garbage characters and framing errors; wrong
  parity or data-bit count can look almost right. Both ends must agree on all four settings, and
  nothing on the wire negotiates them.
- **"UART" is not "RS-232".** The UART is the logic that builds frames. RS-232 is an electrical
  standard with inverted, higher-voltage levels (a 1 is a negative voltage). Wiring an RS-232 port
  straight to a 3.3 V microcontroller pin can destroy the pin; it needs a level-shifting transceiver.
- **No flow control by default.** If the receiver's buffer fills, later bytes are dropped (an
  **overrun** error). Hardware flow control (RTS/CTS wires) or a software protocol is needed when
  the receiver can fall behind.
- **No error correction.** Parity detects an odd number of flipped bits in one frame and nothing
  more. Anything that matters gets a checksum or CRC in the protocol above.

## Recall

<Arrange title="Put the parts of a UART frame in wire order" items={["Idle (high)", "Start bit (low)", "Data bit 0 (LSB)", "Data bit 7 (MSB)", "Parity bit", "Stop bit (high)"]} />

<Recall
  invariant="Idle is high; a frame is start (0), data LSB first, optional parity, stop (1). Both ends agree on baud, data bits, parity and stop bits in advance."
  costs={[["8N1 frame", "10 bits per byte"], ["115200 baud, 8N1", "86.8 µs per byte, 11520 B/s"], ["Clock mismatch, 10-bit frame (ideal)", "under about 5.3% total"]]}
  reachFor="A debug console or a simple link between two chips when you can spare two pins and need no clock wire."
  trap="Wiring TX to TX, or connecting RS-232 voltage levels directly to a logic-level UART pin." />

## References

- Texas Instruments, *PC16550D Universal Asynchronous Receiver/Transmitter with FIFOs* datasheet
  (SNLS378): frame format (5 to 8 data bits, optional parity, 1, 1.5 or 2 stop bits), the 16x
  sampling clock, and framing, parity and overrun errors.
- STMicroelectronics, *RM0383 Reference manual, STM32F411xC/E*, USART chapter (section 19.3): receiver
  oversampling and the tolerated clock-deviation tables, which land at 2 to 4% once real sampling is
  counted.
- Ben Eater, [The RS-232 protocol](https://www.youtube.com/watch?v=AHYNxpqKqwo): asynchronous
  framing shown on an oscilloscope.

## Related Pages

- [SPI](./spi.md): a clocked bus, so no baud agreement and much higher rates.
- [I2C](./i2c.md): two wires shared by many devices, with addresses.
- [UART in Depth](../../../embedded/05-peripherals-and-drivers/uart-in-depth.md): configuring an
  STM32 USART register by register.
