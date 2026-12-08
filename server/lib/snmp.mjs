/* SNMP v2c GET (just enough for status polling) */
import crypto from 'node:crypto';
import dgram from 'node:dgram';

/* ---------------- SNMP v2c GET (just enough for status polling) ---------------- */
export function berLen(n) { if (n < 128) return Buffer.from([n]); if (n < 256) return Buffer.from([0x81, n]); return Buffer.from([0x82, n >> 8, n & 255]); }
export const tlv = (t, v) => Buffer.concat([Buffer.from([t]), berLen(v.length), v]);
export function berInt(n) { const b = []; do { b.unshift(n & 255); n >>= 8; } while (n !== 0 && n !== -1); if (b[0] & 0x80 && n === 0) b.unshift(0); return tlv(0x02, Buffer.from(b)); }
export function berOid(oid) {
  const a = oid.replace(/^\./, '').split('.').map(Number), out = [40 * a[0] + a[1]];
  for (const n of a.slice(2)) { const s = []; let v = n; do { s.unshift(v & 127); v = Math.floor(v / 128); } while (v > 0); for (let i = 0; i < s.length - 1; i++) s[i] |= 128; out.push(...s); }
  return tlv(0x06, Buffer.from(out));
}
export function parseTlv(buf, off) {
  const t = buf[off]; let l = buf[off + 1], h = 2;
  if (l & 0x80) { const n = l & 127; l = 0; for (let i = 0; i < n; i++) l = l * 256 + buf[off + 2 + i]; h = 2 + n; }
  return { t, v: buf.subarray(off + h, off + h + l), end: off + h + l };
}
export function children(v) { const out = []; let o = 0; while (o < v.length) { const x = parseTlv(v, o); out.push(x); o = x.end; } return out; }
export function decodeOid(v) { const a = [Math.floor(v[0] / 40), v[0] % 40]; let n = 0; for (let i = 1; i < v.length; i++) { n = n * 128 + (v[i] & 127); if (!(v[i] & 128)) { a.push(n); n = 0; } } return a.join('.'); }
export function decodeVal(x) {
  if (x.t === 0x02) { let n = 0; for (const b of x.v) n = n * 256 + b; return x.v[0] & 0x80 ? n - 2 ** (8 * x.v.length) : n; }   // signed, e.g. dBm
  if (x.t === 0x04) return x.v.toString();
  if (x.t === 0x41 || x.t === 0x42 || x.t === 0x43) { let n = 0; for (const b of x.v) n = n * 256 + b; return n; }
  if (x.t === 0x46) { let n = 0n; for (const b of x.v) n = n * 256n + BigInt(b); return n; }
  return null; // NULL, noSuchObject, noSuchInstance, endOfMibView
}
export function snmpGet(host, community, oids, { port = 161, timeoutMs = 3000 } = {}) {
  return new Promise((resolve, reject) => {
    const id = crypto.randomInt(1, 2 ** 30);
    const vbs = tlv(0x30, Buffer.concat(oids.map(o => tlv(0x30, Buffer.concat([berOid(o), Buffer.from([0x05, 0x00])])))));
    const pdu = tlv(0xa0, Buffer.concat([berInt(id), berInt(0), berInt(0), vbs]));
    const msg = tlv(0x30, Buffer.concat([berInt(1), tlv(0x04, Buffer.from(community)), pdu]));
    const sock = dgram.createSocket('udp4');
    const timer = setTimeout(() => { sock.close(); reject(new Error('No SNMP response (check host, community and that SNMP is enabled on the radio)')); }, timeoutMs);
    sock.on('message', m => {
      try {
        const top = children(parseTlv(m, 0).v), p = children(top[2].v);
        if (decodeVal(p[0]) !== id) return;
        clearTimeout(timer); sock.close();
        const out = {}; for (const vb of children(p[3].v)) { const [o, v] = children(vb.v); out[decodeOid(o.v)] = decodeVal(v); }
        resolve(out);
      } catch (e) { clearTimeout(timer); sock.close(); reject(e); }
    });
    sock.on('error', e => { clearTimeout(timer); sock.close(); reject(e); });
    sock.send(msg, port, host);
  });
}
