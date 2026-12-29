// ===== Lagring på mobilen (IndexedDB) och filer att dela =====

// Safari vägrar ibland (t.ex. i privat läge) att spara bild- och ljudfiler i databasen, men tar emot rena data
async function toData(v) {
  const o = { ...v };
  for (const k in o) if (o[k] instanceof Blob) o[k] = { data: await o[k].arrayBuffer(), mime: o[k].type };
  return o;
}
function fromData(v) {
  if (v) for (const k in v) if (v[k]?.data instanceof ArrayBuffer) v[k] = new Blob([v[k].data], { type: v[k].mime });
  return v;
}

const Store = {
  mem: { matches: new Map(), fails: new Map(), songs: new Map(), darts: new Map() },
  open() {
    return (this.db ||= new Promise((ok) => {
      try {
        const q = indexedDB.open("pilraknaren", 2);
        q.onupgradeneeded = () => {
          for (const s of ["matches", "fails", "songs", "darts"])
            if (!q.result.objectStoreNames.contains(s)) q.result.createObjectStore(s, { keyPath: "id" });
        };
        q.onsuccess = () => {
          // en nyare version i en annan flik ska kunna uppdatera databasen
          q.result.onversionchange = () => q.result.close();
          ok(q.result);
        };
        q.onerror = () => ok(null);
        setTimeout(() => ok(null), 5000); // en gammal flik håller databasen låst
      } catch {
        ok(null);
      }
    }));
  },
  async run(store, mode, fn) {
    const db = await this.open();
    if (!db) return undefined;
    return new Promise((ok) => {
      try {
        const t = db.transaction(store, mode),
          q = fn(t.objectStore(store));
        t.oncomplete = () => ok(q && q.result);
        t.onerror = t.onabort = () => ok(undefined);
      } catch {
        ok(undefined);
      }
    });
  },
  async put(s, v) {
    const p = await toData(v);
    // pilarna är många och tunga: de får inte ligga kvar i minnet
    if (s === "darts") return this.run(s, "readwrite", (o) => o.put(p));
    this.mem[s].set(v.id, v);
    if (this.mem[s].get(v.id) === v) await this.run(s, "readwrite", (o) => o.put(p));
  },
  async del(s, id) {
    this.mem[s].delete(id);
    await this.run(s, "readwrite", (o) => o.delete(id));
  },
  async all(s) {
    const got = new Map(((await this.run(s, "readonly", (o) => o.getAll())) || []).map((v) => [v.id, fromData(v)]));
    for (const [id, v] of this.mem[s]) got.set(id, v);
    return [...got.values()].sort((a, b) => (a.id > b.id ? 1 : -1));
  },
  async get(s, id) {
    return this.mem[s].get(id) || fromData(await this.run(s, "readonly", (o) => o.get(id)));
  },
  // Gå igenom ett lager post för post utan att läsa in allt. f svarar false när det räcker.
  async walk(s, range, f) {
    const db = await this.open();
    if (!db) return;
    return new Promise((ok) => {
      let i = 0;
      const t = db.transaction(s, "readwrite");
      t.objectStore(s).openCursor(range).onsuccess = (e) => {
        const c = e.target.result;
        if (c && f(c, i++) !== false) c.continue();
      };
      t.oncomplete = t.onerror = t.onabort = () => ok();
    });
  },
  async clear(s) {
    this.mem[s].clear();
    await this.run(s, "readwrite", (o) => o.clear());
  },
};

// Enkel ZIP utan komprimering (bilderna är redan JPEG)
async function makeZip(files) {
  const enc = new TextEncoder(),
    table = Array.from({ length: 256 }, (_, n) => {
      for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
      return n >>> 0;
    });
  const crc = (b) => {
    let c = 0xffffffff;
    for (const x of b) c = table[(c ^ x) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const parts = [],
    dir = [];
  let pos = 0;
  for (const [name, data] of files) {
    const n = enc.encode(name),
      b = typeof data === "string" ? enc.encode(data) : new Uint8Array(await data.arrayBuffer()),
      c = crc(b);
    const head = (sig, central) => {
      const v = new DataView(new ArrayBuffer(central ? 46 : 30));
      let o = 0;
      const u16 = (x) => (v.setUint16(o, x, true), (o += 2)),
        u32 = (x) => (v.setUint32(o, x, true), (o += 4));
      u32(sig);
      if (central) u16(20);
      (u16(20), u16(0x0800), u16(0), u16(0), u16(0x5c21), u32(c), u32(b.length), u32(b.length), u16(n.length), u16(0));
      if (central) (u16(0), u16(0), u16(0), u32(0), u32(pos));
      return new Uint8Array(v.buffer);
    };
    dir.push(head(0x02014b50, true), n);
    parts.push(head(0x04034b50), n, b);
    pos += 30 + n.length + b.length;
  }
  const size = dir.reduce((s, p) => s + p.length, 0),
    e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, files.length, true);
  e.setUint16(10, files.length, true);
  e.setUint32(12, size, true);
  e.setUint32(16, pos, true);
  return new Blob([...parts, ...dir, new Uint8Array(e.buffer)], { type: "application/zip" });
}
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
// Spara en fil: dela i mobilen om det går, annars ladda ner. Svarar false om man ångrar sig.
async function saveFile(name, blob) {
  const file = new File([blob], name, { type: blob.type });
  const inClaude = await Promise.race([window.claude?.use?.("downloads") ?? null, new Promise((ok) => setTimeout(ok, 1500, null))]).catch(
    () => null,
  );
  if (inClaude) return inClaude.save({ filename: name, data: blob });
  if (matchMedia("(pointer:coarse)").matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (e) {
      if (e.name === "AbortError") return false;
    }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
