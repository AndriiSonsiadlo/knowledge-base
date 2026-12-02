---
id: spi
title: SPI
sidebar_label: SPI
sidebar_position: 2
tags: [computer-science, buses-and-io, serial, spi]
---

# SPI

A [UART](./uart.md) needs both ends to agree on a bit rate and spends two bits of every ten on
framing. For a display, an SD card or a flash chip that has to move megabytes, that is too slow and
too fragile. **SPI** (Serial Peripheral Interface) sends the clock along with the data: one side
drives a clock wire and every clock pulse moves one bit. No baud agreement, no start or stop bits,
and the clock can run as fast as the wiring and the slowest chip allow, commonly tens of MHz.

**Prerequisites:** [UART](./uart.md) (serial framing and why it needs an agreed rate).

## The mental model: two shift registers in a ring

SPI has one **controller** (it drives the clock) and one or more **peripherals**. Four signals:

| Signal | Driven by | Purpose |
|---|---|---|
| **SCLK** | Controller | The clock. One bit moves per clock cycle. |
| **MOSI** (also COPI, SDO) | Controller | Controller out, peripheral in. |
| **MISO** (also CIPO, SDI) | Selected peripheral | Peripheral out, controller in. |
| **CS** (also SS, chip select, usually active low) | Controller, one per peripheral | Selects which peripheral listens and drives MISO. |

Inside, the controller and the selected peripheral each hold an 8-bit **shift register**, and MOSI
and MISO join them into one 16-bit ring. On each clock cycle both shift by one: a bit leaves the
controller on MOSI while a bit leaves the peripheral on MISO. After eight cycles the two bytes have
**swapped**. That is why SPI is always full duplex: to read a byte, the controller must send one
(often a dummy `0x00` or `0xFF`), and every write also brings a byte back.

<Diagram flow title="One SPI byte: two shift registers swap contents" accent="green" caption="Eight SCLK cycles move eight bits each way at once. The controller always receives exactly as many bits as it sends.">
  <DiagramRow>
    <DiagramNode icon="cpu" title="Controller shift register" accent>Byte to send, MSB first</DiagramNode>
    <DiagramArrow direction="right" label="MOSI, 1 bit per clock" />
    <DiagramNode icon="memory-stick" title="Peripheral shift register">Byte it wants to return</DiagramNode>
    <DiagramArrow direction="right" label="MISO, 1 bit per clock" />
    <DiagramNode icon="cpu" title="Back into the controller">Bits enter at the LSB end</DiagramNode>
  </DiagramRow>
</Diagram>

SPI has **no addresses**. The controller picks a peripheral by pulling that peripheral's CS line
low; every other peripheral sees its CS high and leaves MISO undriven (high impedance). The price is
pins: N peripherals need 3 + N wires.

<Figure src="/img/cs/buses-and-io/spi-three-peripherals.png"
        alt="An SPI controller wired to three peripherals: SCLK, MOSI and MISO are shared by all three, while three separate slave-select lines each run to exactly one peripheral"
        caption="SCLK, MOSI and MISO are shared; the select lines are not. The figure uses the older master/slave labels for controller/peripheral." />

## Clock modes: CPOL and CPHA

SPI has no formal specification (it began as a Motorola microcontroller feature), so chips disagree
about which clock edge carries the data. Two settings describe every variant:

- **CPOL** (clock polarity): the level SCLK rests at between transfers. CPOL = 0 idles low,
  CPOL = 1 idles high.
- **CPHA** (clock phase): which edge **samples** the data. CPHA = 0 samples on the first (leading)
  edge of each clock cycle, so the first bit must already be on the wire when CS goes low. CPHA = 1
  samples on the second (trailing) edge; the leading edge is where the sender shifts out the next bit.

The pair is numbered as a **mode**: mode = 2 x CPOL + CPHA. Mode 0 (CPOL 0, CPHA 0) is the most
common. The datasheet's timing diagram tells you which one a chip uses; the controller must be set
to match.

<Simulator title="SPI mode explorer" accent="green" caption="One byte, MSB first. Dashed lines mark where both sides sample; data changes on the opposite edge. Mode = 2 x CPOL + CPHA, as defined in the Linux SPI documentation." params={[
  { id: "cpol", label: "CPOL (idle level)", value: 0, options: [{ value: 0, label: "0: idle low" }, { value: 1, label: "1: idle high" }] },
  { id: "cpha", label: "CPHA (sampling edge)", value: 0, options: [{ value: 0, label: "0: leading edge" }, { value: 1, label: "1: trailing edge" }] },
  { id: "byte", label: "Byte on MOSI", kind: "bits", width: 8, value: 165 },
]}>
  {({ cpol, cpha, byte }) => {
    const T = 40, x0 = 34, n = 8, w = x0 + (n + 1) * T;
    const hi = 10, lo = 34, dHi = 58, dLo = 82;
    const idle = cpol ? hi : lo, act = cpol ? lo : hi;
    const clk = [`${0},${idle}`, `${x0},${idle}`];
    for (let i = 0; i < n; i++) {
      const a = x0 + i * T, m = a + T / 2, b = a + T;
      if (cpha === 0) clk.push(`${m},${idle}`, `${m},${act}`, `${b},${act}`, `${b},${idle}`);
      else clk.push(`${a},${act}`, `${m},${act}`, `${m},${idle}`, `${b},${idle}`);
    }
    clk.push(`${w},${idle}`);
    const bits = Array.from({ length: n }, (_, i) => (byte >> (7 - i)) & 1);
    const data = [];
    bits.forEach((v, i) => { const y = v ? dHi : dLo; data.push(`${x0 + i * T},${y}`, `${x0 + (i + 1) * T},${y}`); });
    const sampleRises = (cpha === 0) === (cpol === 0);
    const mode = 2 * cpol + cpha;
    return (
      <div>
        <svg viewBox={`0 0 ${w} 112`} role="img" aria-label={`SPI mode ${mode}: clock idles ${cpol ? "high" : "low"}, data sampled on the ${sampleRises ? "rising" : "falling"} edge, MOSI bits ${bits.join(" ")}`} style={{ width: "100%", maxWidth: `${w}px`, display: "block" }}>
          <text x={0} y={hi + 14} fontSize="10" fill="currentColor">SCLK</text>
          <text x={0} y={dHi + 14} fontSize="10" fill="currentColor">MOSI</text>
          {bits.map((_, i) => <line key={`s${i}`} x1={x0 + i * T + T / 2} x2={x0 + i * T + T / 2} y1={4} y2={90} stroke="var(--kb-dg-accent)" strokeDasharray="3 3" opacity={0.7} />)}
          <polyline points={clk.join(" ")} fill="none" stroke="currentColor" strokeWidth={2} />
          <polyline points={data.join(" ")} fill="none" stroke="var(--kb-dg-accent)" strokeWidth={2.5} />
          {bits.map((v, i) => <text key={`b${i}`} x={x0 + i * T + T / 2} y={104} textAnchor="middle" fontSize="10" fill="currentColor">b{7 - i}={v}</text>)}
        </svg>
        <p className="kb-sim__big">Mode {mode}: sample on the {sampleRises ? "rising" : "falling"} edge, shift on the {sampleRises ? "falling" : "rising"} edge</p>
        <p className="kb-sim__note">{cpha === 0 ? "CPHA 0: bit 7 must be on MOSI before the first edge, so it appears as soon as CS goes low." : "CPHA 1: the first edge shifts bit 7 out, the second edge samples it."}</p>
      </div>
    );
  }}
</Simulator>

Step through all four modes and look only at the dashed lines: the data is stable across every
sampling edge in every mode. The modes differ in which physical edge (rising or falling) that is,
and therefore in where the data may change. Modes 0 and 3 both sample on the rising edge, which is
why many chips accept either.

## One transaction, step by step

A typical command-response exchange with a flash chip or sensor:

1. The controller sets SCLK to its idle level and pulls the peripheral's **CS low**.
2. It clocks out a **command byte** on MOSI (for example "read status"). What arrives on MISO during
   that byte is usually meaningless, since the peripheral does not know the command yet.
3. It clocks out **dummy bytes**; the peripheral fills MISO with the response, one bit per clock.
4. It releases **CS high**. The peripheral resets its command state and stops driving MISO.

The CS edge is part of the protocol: many peripherals start a new command on the falling edge of CS
and execute a write only on its rising edge. Holding CS low across several bytes, or toggling it
between bytes, can mean different things to the same chip.

## Worked example: reading a JEDEC ID

Most SPI NOR flash chips answer the JEDEC **Read Identification** command `0x9F` with a
manufacturer byte and two device bytes (Winbond calls them memory type and capacity). In mode 0:

| Clock cycles | MOSI (controller sends) | MISO (flash sends) |
|---|---|---|
| 1 to 8 | `0x9F` (command) | don't care |
| 9 to 16 | `0x00` (dummy) | manufacturer ID |
| 17 to 24 | `0x00` (dummy) | device ID, byte 1 |
| 25 to 32 | `0x00` (dummy) | device ID, byte 2 |

That is 4 bytes clocked to receive 3. At a 10 MHz SCLK each bit takes 100 ns, so the 32 bits take
3.2 µs, plus whatever CS setup and hold times the datasheet requires. The specific ID values are in
each chip's datasheet; on Linux, `spidev` or the MTD layer reads them.

## Pitfalls

- **Mode mismatch.** If the controller samples on the edge where the peripheral changes data, it
  reads bits mid-transition. The usual symptom is every byte off by one bit position (shifted left
  or right), not random garbage.
- **No acknowledgement.** A missing or dead peripheral leaves MISO floating, which reads as all
  `0xFF` or all `0x00`. Nothing on the bus reports the failure; check an ID register at start-up.
- **Bit order and word size vary.** MSB first is usual but not universal, and some peripherals use
  16- or 24-bit words. The datasheet decides.
- **Speed is limited by the wiring.** The clock rate a chip supports is a maximum. Long wires,
  breadboards and the round trip on MISO (the peripheral responds to an edge, and its bit must
  travel back before the controller samples) lower what actually works.
- **Unselected peripherals must release MISO.** A part that keeps driving MISO while its CS is high
  corrupts every other device on the bus.

## Recall

<Arrange title="Match each SPI mode to its clock idle level and sampling edge" slots={["Mode 0", "Mode 1", "Mode 2", "Mode 3"]} items={["Idle low, sample rising", "Idle low, sample falling", "Idle high, sample falling", "Idle high, sample rising"]} />

<Recall
  invariant="The controller drives SCLK and one CS per peripheral; every clock shifts one bit out on MOSI and one bit in on MISO, so sending and receiving always happen together."
  costs={[["Wires for N peripherals", "3 + N"], ["Overhead per byte", "none (no start, stop or ACK bits)"], ["Mode number", "2 x CPOL + CPHA"]]}
  reachFor="Moving bulk data to a display, SD card, flash or fast ADC on the same board."
  trap="Setting the wrong CPOL/CPHA: the bus still 'works' but every byte comes back shifted by a bit." />

## References

- Linux kernel documentation, [Overview of Linux kernel SPI support](https://docs.kernel.org/spi/spi-summary.html):
  the CPOL/CPHA definitions, mode numbering, and the note that SPI has no formal standard.
- Motorola, *M68HC11 Reference Manual*, SPI chapter: the original clock polarity and phase scheme.
- Winbond, *W25Q128JV* datasheet, "Read JEDEC ID (9Fh)": the command and its three-byte response
  (manufacturer, memory type, capacity); JEDEC JEP106 assigns the manufacturer codes.
- Ben Eater, [SPI: The serial peripheral interface](https://www.youtube.com/watch?v=MCi7dCBhVpQ):
  SPI traffic on a logic analyser.

## Related Pages

- [UART](./uart.md): the unclocked alternative.
- [I2C](./i2c.md): fewer wires, addresses and acknowledgements, much lower speed.
- [SPI in Depth](../../../embedded/05-peripherals-and-drivers/spi-in-depth.md): configuring an STM32
  SPI peripheral, chip-select timing and signal integrity.
