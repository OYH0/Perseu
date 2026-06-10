import PDFDocument from 'pdfkit';
import { formatarMoeda } from '@churrascaria/shared';

export interface PdfRow {
  cols: (string | number)[];
}

export interface PdfMeta {
  titulo: string;
  modulo: string;
  empresa?: string;
  geradoPor: string;
  filtros?: Record<string, string | undefined>;
}

export interface PdfTable {
  headers: string[];
  rows: PdfRow[];
  alignment?: ('left' | 'right' | 'center')[];
}

/**
 * Renderiza um PDF padrão com cabeçalho, metadados, tabela e rodapé.
 * Nunca inclui senhas, tokens ou dados sensíveis — quem chama prepara as colunas.
 */
export function gerarPdfTabela(meta: PdfMeta, tabela: PdfTable): NodeJS.ReadableStream {
  const doc = new PDFDocument({ size: 'A4', margin: 40 });
  const W = doc.page.width - 80;

  // Header
  doc
    .fontSize(16)
    .fillColor('#1a1a1a')
    .text(meta.titulo, { align: 'left' });
  doc
    .fontSize(9)
    .fillColor('#666')
    .text(`Módulo: ${meta.modulo}`, { continued: true })
    .text(`     Gerado em: ${new Date().toLocaleString('pt-BR')}`, { continued: true })
    .text(`     Por: ${meta.geradoPor}`);
  if (meta.empresa) doc.text(`Empresa: ${meta.empresa}`);

  if (meta.filtros) {
    const ativos = Object.entries(meta.filtros)
      .filter(([, v]) => v != null && v !== '' && v !== 'Todas' && v !== 'Todos')
      .map(([k, v]) => `${k}: ${v}`);
    if (ativos.length > 0) {
      doc.fillColor('#a85a00').text(`Filtros aplicados: ${ativos.join(' · ')}`);
    }
  }

  doc.moveDown();
  doc.moveTo(40, doc.y).lineTo(40 + W, doc.y).strokeColor('#ddd').stroke();
  doc.moveDown(0.5);

  // Tabela
  const colCount = tabela.headers.length;
  const colW = W / colCount;
  const alignment = tabela.alignment ?? Array(colCount).fill('left');

  doc.fontSize(8).fillColor('#666');
  tabela.headers.forEach((h, i) => {
    doc.text(h.toUpperCase(), 40 + i * colW, doc.y, {
      width: colW - 4,
      align: alignment[i] ?? 'left',
      continued: i < colCount - 1,
    });
  });
  doc.moveDown(0.5);
  doc.moveTo(40, doc.y).lineTo(40 + W, doc.y).stroke();
  doc.moveDown(0.3);

  doc.fontSize(9).fillColor('#1a1a1a');
  for (const row of tabela.rows) {
    if (doc.y > doc.page.height - 60) {
      doc.addPage();
    }
    row.cols.forEach((c, i) => {
      doc.text(String(c), 40 + i * colW, doc.y, {
        width: colW - 4,
        align: alignment[i] ?? 'left',
        continued: i < colCount - 1,
      });
    });
    doc.moveDown(0.2);
  }

  doc.moveDown();
  doc
    .fontSize(7)
    .fillColor('#999')
    .text(`Total de registros: ${tabela.rows.length}`, { align: 'right' });

  doc.end();
  return doc as unknown as NodeJS.ReadableStream;
}

export function brl(v: number | string): string {
  return formatarMoeda(typeof v === 'string' ? Number(v) : v);
}
