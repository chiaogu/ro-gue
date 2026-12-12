// A save as a file (issue 36, by request: not one to read or change by hand): the save's JSON, deflated, under a
// check of it, all of it scrambled and written as base64 after a mark. A file changed by hand fails its check and is
// not taken. The same code runs in node (scripts/savefile.mjs) to read one or to make one from a JSON save.
const MARK = 'ROSAVE1:', SALT = 'ro-gue/save';

// a 32-bit hash of string s (FNV-1a)
function hash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}
// the bytes of b scrambled (or put back: the same both ways) by a stream seeded from SALT (mulberry32)
function scramble(b) {
  let a = hash(SALT);
  const out = new Uint8Array(b.length);
  for (let i = 0; i < b.length; i++) {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    out[i] = b[i] ^ ((t ^ (t >>> 14)) & 255);
  }
  return out;
}
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());
const toB64 = b => { let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const fromB64 = s => Uint8Array.from(atob(s), ch => ch.charCodeAt(0));

// save g as the text of its file
export async function encodeSave(g) {
  const json = JSON.stringify(g), body = await pipe(new TextEncoder().encode(json), new CompressionStream('deflate-raw'));
  const all = new Uint8Array(4 + body.length);
  new DataView(all.buffer).setUint32(0, hash(SALT + json));
  all.set(body, 4);
  return MARK + toB64(scramble(all)).replace(/.{1,76}/g, '$&\n');
}
// the save in a file's text; null when it is not one or its check fails (changed by hand, or cut short)
export async function decodeSave(text) {
  try {
    text = String(text).trim();
    if (!text.startsWith(MARK)) return null;
    const all = scramble(fromB64(text.slice(MARK.length).replace(/\s+/g, '')));
    const json = new TextDecoder().decode(await pipe(all.subarray(4), new DecompressionStream('deflate-raw')));
    if (new DataView(all.buffer).getUint32(0) !== hash(SALT + json)) return null;
    return JSON.parse(json);
  } catch (e) { return null; }
}
export const SAVE_EXT = '.rosave';
