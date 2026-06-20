import { deflateRawSync } from 'node:zlib';

/**
 * Gerador de ZIP mínimo (1 arquivo, método deflate) em Node puro — evita dependência
 * externa. Suficiente para empacotar o JSON de backup como .zip.
 */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = (CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8)) >>> 0;
  return (c ^ 0xffffffff) >>> 0;
}

/** Empacota um único conteúdo de texto em um Buffer .zip válido. */
export function criarZip(nomeArquivo: string, conteudo: string): Buffer {
  const nameBuf = Buffer.from(nomeArquivo, 'utf8');
  const data = Buffer.from(conteudo, 'utf8');
  const comp = deflateRawSync(data);
  const crc = crc32(data);

  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0); // assinatura local file header
  local.writeUInt16LE(20, 4); // versão necessária
  local.writeUInt16LE(0, 6); // flags
  local.writeUInt16LE(8, 8); // método = deflate
  local.writeUInt16LE(0, 10); // hora
  local.writeUInt16LE(0, 12); // data
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(comp.length, 18); // tamanho comprimido
  local.writeUInt32LE(data.length, 22); // tamanho original
  local.writeUInt16LE(nameBuf.length, 26);
  local.writeUInt16LE(0, 28); // extra len

  const central = Buffer.alloc(46);
  central.writeUInt32LE(0x02014b50, 0); // assinatura central dir
  central.writeUInt16LE(20, 4); // version made by
  central.writeUInt16LE(20, 6); // version needed
  central.writeUInt16LE(0, 8);
  central.writeUInt16LE(8, 10);
  central.writeUInt16LE(0, 12);
  central.writeUInt16LE(0, 14);
  central.writeUInt32LE(crc, 16);
  central.writeUInt32LE(comp.length, 20);
  central.writeUInt32LE(data.length, 24);
  central.writeUInt16LE(nameBuf.length, 28);
  central.writeUInt16LE(0, 30);
  central.writeUInt16LE(0, 32);
  central.writeUInt16LE(0, 34);
  central.writeUInt16LE(0, 36);
  central.writeUInt32LE(0, 38);
  central.writeUInt32LE(0, 42); // offset do local header

  const localTotal = local.length + nameBuf.length + comp.length;
  const centralTotal = central.length + nameBuf.length;

  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0); // End Of Central Directory
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(1, 8); // entradas neste disco
  eocd.writeUInt16LE(1, 10); // total de entradas
  eocd.writeUInt32LE(centralTotal, 12);
  eocd.writeUInt32LE(localTotal, 16); // offset do central dir
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([local, nameBuf, comp, central, nameBuf, eocd]);
}
