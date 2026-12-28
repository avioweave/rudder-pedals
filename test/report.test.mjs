// Bit unpacking of the pedals' 3-byte report: every field at its edges (X, Y 0 / 127; Rz 0 / 256 / 511), fields
// that cross byte borders, the ignored padding bit, and packReport as the exact inverse.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { unpackReport, packReport, toHex, bytesOf, FIELDS, RAW_MAX, PADDING_BIT } from '../src/report.js';

test('the field table matches the real description: 7-bit X, 7-bit Y, 9-bit Rz, padding bit 23', () => {
  assert.deepEqual(FIELDS.map((f) => [f.usage, f.bit, f.size, f.max]), [['X', 0, 7, 127], ['Y', 7, 7, 127], ['Rz', 14, 9, 511]]);
  assert.deepEqual(RAW_MAX, { x: 127, y: 127, rz: 511 });
  assert.equal(PADDING_BIT, 23);
});

test('all zero and all ones', () => {
  assert.deepEqual(unpackReport([0, 0, 0]), { x: 0, y: 0, rz: 0 });
  assert.deepEqual(unpackReport([0xff, 0xff, 0xff]), { x: 127, y: 127, rz: 511 });
  assert.deepEqual(unpackReport([0xff, 0xff, 0x7f]), { x: 127, y: 127, rz: 511 }, 'padding bit clear');
});

test('X alone: bits 0-6 of byte 0', () => {
  assert.deepEqual(unpackReport([0x7f, 0, 0]), { x: 127, y: 0, rz: 0 });
  assert.deepEqual(unpackReport([0x01, 0, 0]), { x: 1, y: 0, rz: 0 });
  assert.deepEqual(unpackReport([0x40, 0, 0]), { x: 64, y: 0, rz: 0 }, 'X top bit = byte 0 bit 6');
});

test('Y alone: byte 0 bit 7 then byte 1 bits 0-5 (crosses a byte border)', () => {
  assert.deepEqual(unpackReport([0x80, 0x3f, 0]), { x: 0, y: 127, rz: 0 });
  assert.deepEqual(unpackReport([0x80, 0, 0]), { x: 0, y: 1, rz: 0 }, 'Y lowest bit is byte 0 bit 7');
  assert.deepEqual(unpackReport([0, 0x20, 0]), { x: 0, y: 64, rz: 0 }, 'Y top bit is byte 1 bit 5');
  assert.deepEqual(unpackReport([0, 0x01, 0]), { x: 0, y: 2, rz: 0 });
});

test('Rz alone: byte 1 bits 6-7 then byte 2 bits 0-6 (crosses a byte border)', () => {
  assert.deepEqual(unpackReport([0, 0xc0, 0x7f]), { x: 0, y: 0, rz: 511 });
  assert.deepEqual(unpackReport([0, 0x40, 0]), { x: 0, y: 0, rz: 1 }, 'Rz lowest bit is byte 1 bit 6');
  assert.deepEqual(unpackReport([0, 0, 0x40]), { x: 0, y: 0, rz: 256 }, 'center 256 = byte 2 bit 6 alone');
  assert.deepEqual(unpackReport([0, 0xc0, 0x3f]), { x: 0, y: 0, rz: 255 });
  assert.deepEqual(unpackReport([0, 0x40, 0x40]), { x: 0, y: 0, rz: 257 });
});

test('every field edge combined (X, Y in 0/127, Rz in 0/256/511) round-trips through pack and unpack', () => {
  for (const x of [0, 1, 126, 127]) for (const y of [0, 1, 126, 127]) for (const rz of [0, 1, 255, 256, 257, 510, 511]) {
    const bytes = packReport({ x, y, rz });
    assert.equal(bytes.length, 3);
    assert.deepEqual(unpackReport(bytes), { x, y, rz }, `x ${x} y ${y} rz ${rz} -> ${toHex(bytes)}`);
    assert.deepEqual(unpackReport(packReport({ x, y, rz }, 1)), { x, y, rz }, 'padding bit set changes nothing');
  }
});

test('known byte patterns', () => {
  assert.equal(toHex(packReport({ x: 0, y: 0, rz: 256 })), '00 00 40', 'feet off');
  assert.equal(toHex(packReport({ x: 127, y: 0, rz: 256 })), '7f 00 40', 'X full');
  assert.equal(toHex(packReport({ x: 0, y: 127, rz: 256 })), '80 3f 40', 'Y full');
  assert.equal(toHex(packReport({ x: 0, y: 0, rz: 0 })), '00 00 00', 'Rz low end');
  assert.equal(toHex(packReport({ x: 0, y: 0, rz: 511 })), '00 c0 7f', 'Rz high end');
  assert.equal(toHex(packReport({ x: 0, y: 0, rz: 0 }, 1)), '00 00 80', 'padding = byte 2 bit 7');
});

test('every single bit lands in exactly one field', () => {
  for (let bit = 0; bit < 24; bit++) {
    const bytes = [0, 0, 0]; bytes[bit >> 3] = 1 << (bit & 7);
    const r = unpackReport(bytes);
    const f = FIELDS.find((x) => bit >= x.bit && bit < x.bit + x.size);
    const want = { x: 0, y: 0, rz: 0 };
    if (f) want[f.key] = 1 << (bit - f.bit);
    assert.deepEqual(r, want, `bit ${bit}`);
  }
});

test('accepts DataView, Uint8Array, ArrayBuffer and arrays; ignores extra bytes; rejects short reports', () => {
  const b = packReport({ x: 5, y: 6, rz: 300 });
  for (const form of [b, b.buffer, new DataView(b.buffer), [...b]]) assert.deepEqual(unpackReport(form), { x: 5, y: 6, rz: 300 });
  const offset = new Uint8Array([9, ...b, 9]);
  assert.deepEqual(unpackReport(new DataView(offset.buffer, 1, 3)), { x: 5, y: 6, rz: 300 }, 'a view into a bigger buffer');
  assert.deepEqual(unpackReport([...b, 0xff]), { x: 5, y: 6, rz: 300 });
  assert.throws(() => unpackReport([0, 0]), /3 bytes/);
  assert.throws(() => bytesOf('abc'), TypeError);
});

test('packReport refuses numbers outside a field', () => {
  assert.throws(() => packReport({ x: 128 }), /X must be/);
  assert.throws(() => packReport({ y: -1 }), /Y must be/);
  assert.throws(() => packReport({ rz: 512 }), /Rz must be/);
  assert.throws(() => packReport({ rz: 1.5 }), /Rz must be/);
});
