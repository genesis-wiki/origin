(() => {
  "use strict";

  const maxEntryBytes = 16 * 1024 * 1024;
  const utf8Flag = 0x0800;
  const dosDate = 0x0021; // 1980-01-01, the earliest DOS date.
  const version = 20; // ZIP 2.0, with MS-DOS as the creator platform.
  const encoder = new TextEncoder();
  const crcTable = Uint32Array.from({ length: 256 }, (_, byte) => {
    for (let bit = 0; bit < 8; bit += 1) {
      byte = (byte >>> 1) ^ ((byte & 1) ? 0xedb88320 : 0);
    }
    return byte;
  });

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 0xff];
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function encodeEntry(text, name) {
    if (typeof text !== "string") {
      throw new TypeError(name + " must be a string.");
    }
    if (text.length > maxEntryBytes) {
      throw new RangeError(name + " exceeds 16 MiB in UTF-8.");
    }
    // In Unicode mode, this matches only unpaired UTF-16 surrogates.
    if (/[\uD800-\uDFFF]/u.test(text)) {
      throw new TypeError(name + " contains an unpaired UTF-16 surrogate.");
    }

    const bytes = encoder.encode(text);
    if (bytes.length > maxEntryBytes) {
      throw new RangeError(name + " exceeds 16 MiB in UTF-8.");
    }
    return bytes;
  }

  function writeFileFields(header, offset, size, checksum, nameLength) {
    header.setUint16(offset, version, true);
    header.setUint16(offset + 2, utf8Flag, true);
    // Zero compression method and time: stored, not compressed, at midnight.
    header.setUint16(offset + 8, dosDate, true);
    header.setUint32(offset + 10, checksum, true);
    header.setUint32(offset + 14, size, true);
    header.setUint32(offset + 18, size, true);
    header.setUint16(offset + 22, nameLength, true);
  }

  function make(original, revision, report, instructions) {
    const entries = [
      ["original.star", original],
      ["revision.star", revision],
      ["comparison.json", report],
      ["NEXT.txt", instructions],
    ];

    const localParts = [];
    const centralParts = [];
    let localSize = 0;
    let centralSize = 0;
    for (const [name, text] of entries) {
      const nameBytes = encoder.encode(name);
      const bytes = encodeEntry(text, name);
      const checksum = crc32(bytes);

      const local = new DataView(new ArrayBuffer(30));
      local.setUint32(0, 0x04034b50, true);
      writeFileFields(local, 4, bytes.length, checksum, nameBytes.length);

      const central = new DataView(new ArrayBuffer(46));
      central.setUint32(0, 0x02014b50, true);
      central.setUint16(4, version, true);
      writeFileFields(central, 6, bytes.length, checksum, nameBytes.length);
      central.setUint32(38, 0x20, true); // DOS archive attribute for a regular file.
      central.setUint32(42, localSize, true);

      localParts.push(local.buffer, nameBytes, bytes);
      centralParts.push(central.buffer, nameBytes);
      localSize += local.byteLength + nameBytes.length + bytes.length;
      centralSize += central.byteLength + nameBytes.length;
    }

    // Four entries of at most 16 MiB each fit in classic ZIP's 32-bit fields.
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true);
    end.setUint16(8, entries.length, true);
    end.setUint16(10, entries.length, true);
    end.setUint32(12, centralSize, true);
    end.setUint32(16, localSize, true);

    return new Blob([...localParts, ...centralParts, end.buffer], { type: "application/zip" });
  }

  window.OriginArchive = Object.freeze({ make });
})();
