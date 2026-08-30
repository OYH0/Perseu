/**
 * Deriva o schema SQLite a partir do schema Postgres do PDV.
 *
 * POR QUE DERIVAR, E NÃO MANTER DOIS ARQUIVOS
 * O PDV passa a ter dois destinos (ADR-020): Postgres no servidor da loja e
 * SQLite dentro do PerseuPDV Desktop. Dois schemas escritos à mão divergem — e a
 * divergência aparece como bug de dado no caixa, semanas depois. Aqui o Postgres
 * é a ÚNICA fonte de verdade; o SQLite é sempre gerado.
 *
 * AS TRÊS TRANSFORMAÇÕES, e por que cada uma existe (medidas no spike da ADR-020,
 * não supostas — o `prisma validate` recusa as duas primeiras):
 *
 * 1. `@db.Decimal(x,y)` sai. "Native type Decimal is not supported for sqlite
 *    connector". O `Decimal` escalar FICA: ida e volta de dinheiro é exata
 *    (1234.56, 0.07, 0.1+0.2=0.3 em decimal.js).
 * 2. `String[]` vira `String`. "The current connector does not support lists of
 *    primitive types". O valor passa a ser separado por vírgula — ver
 *    `listaDeTexto()` em `apps/pdv-api/src/db/lista.ts`.
 * 3. provider e url mudam; o client é gerado num diretório PRÓPRIO, para não
 *    sobrescrever o client Postgres de quem estiver desenvolvendo.
 *
 * ⚠️ RESTRIÇÃO QUE O ARQUIVO GERADO NÃO CONSEGUE EXPRESSAR: no SQLite a coluna
 * fica fisicamente `real` (float64). Valor individual volta exato, mas
 * `SELECT SUM(dinheiro)` devolve 0.30000000000000004. Por isso a ADR-020 proíbe
 * `_sum` sobre dinheiro no PDV — a soma é sempre em JS, com decimal.js.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const aqui = dirname(fileURLToPath(import.meta.url));
const origem = join(aqui, 'schema.prisma');
const destino = join(aqui, 'schema.sqlite.prisma');

const cabecalho = `// ⚠️ ARQUIVO GERADO — não edite à mão.
// Fonte: prisma/schema.prisma · Gerador: prisma/gerar-schema-sqlite.mjs
// Rode \`npm run db:schema:sqlite -w @perseu/pdv-api\` depois de mudar o schema.

`;

let s = readFileSync(origem, 'utf8');

// 3) datasource e destino do client
s = s.replace(/provider\s*=\s*"postgresql"/, 'provider = "sqlite"');
s = s.replace(/url\s*=\s*env\("DATABASE_URL"\)/, 'url      = env("PDV_SQLITE_URL")');
s = s.replace(/output\s*=\s*"\.\.\/generated\/prisma"/, 'output   = "../generated/prisma-sqlite"');

// 1) tipos nativos de Decimal
const decimaisAntes = (s.match(/@db\.Decimal\(\s*\d+\s*,\s*\d+\s*\)/g) ?? []).length;
s = s.replace(/\s*@db\.Decimal\(\s*\d+\s*,\s*\d+\s*\)/g, '');

// 2) listas de primitivos → texto separado por vírgula
const listas = [...s.matchAll(/^\s*(\w+)\s+String\[\]([^\n]*)$/gm)].map((m) => m[1]);
s = s.replace(/^(\s*)(\w+)(\s+)String\[\]([^\n]*)$/gm, (_l, ind, campo, esp, resto) => {
  const padrao = resto.match(/@default\(\[([^\]]*)\]\)/);
  const valores = padrao ? padrao[1].split(',').map((v) => v.trim().replace(/^"|"$/g, '')).join(',') : null;
  const novoResto = padrao ? resto.replace(/@default\(\[[^\]]*\]\)/, `@default("${valores}")`) : resto;
  // marca no próprio arquivo: quem ler o gerado precisa saber que é lista serializada
  return `${ind}${campo}${esp}String${novoResto} // lista separada por vírgula (SQLite não tem array)`;
});

if (decimaisAntes === 0) console.warn('[sqlite] nenhum @db.Decimal encontrado — o schema mudou de forma?');

writeFileSync(destino, cabecalho + s);
console.log(`[sqlite] schema gerado: ${decimaisAntes} @db.Decimal removidos, ${listas.length} lista(s) convertida(s)${listas.length ? ' (' + listas.join(', ') + ')' : ''}.`);
