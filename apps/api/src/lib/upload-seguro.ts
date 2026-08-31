/**
 * Valida que o arquivo enviado é MESMO a imagem que diz ser.
 *
 * O `mimetype` do multipart é declarado pelo CLIENTE e portanto forjável: sem
 * esta conferência, um `.php` ou um HTML com script poderia ser gravado na pasta
 * pública `/uploads` apenas dizendo `image/png`. Aqui os magic bytes decidem.
 *
 * O caso do SVG é diferente dos outros e por isso tem tratamento próprio: SVG é
 * XML, executa script no navegador e é vetor clássico de XSS armazenado. Além do
 * cabeçalho, bloqueia script, handlers de evento, iframe, foreignObject e
 * entidades externas.
 *
 * Estava embutido em `admin/config.routes.ts` e passou a ser necessário também no
 * upload de imagem de produto — extraído para não virar duas cópias que se
 * desencontram na próxima correção (ADR-010).
 */
export function uploadSeguro(buf: Buffer, mimetype: string): boolean {
  if (buf.length < 12) return false;
  switch (mimetype) {
    case 'image/png':
      return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    case 'image/jpeg':
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    case 'image/webp':
      return buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP';
    case 'image/svg+xml': {
      const txt = buf.toString('utf8').toLowerCase();
      if (!txt.includes('<svg')) return false;
      return !/<script|javascript:|on\w+\s*=|<foreignobject|<!entity|<iframe/.test(txt);
    }
    default:
      return false;
  }
}
