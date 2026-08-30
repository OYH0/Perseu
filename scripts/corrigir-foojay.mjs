/**
 * Destrava o build nativo do Android (dev build do mobile). Duas correções.
 *
 * O QUE ACONTECE SEM ISTO
 * O `@react-native/gradle-plugin` (RN 0.85.3) fixa o resolvedor de toolchains
 * `org.gradle.toolchains.foojay-resolver-convention` na versão 0.5.0. Essa versão
 * referencia `JvmVendorSpec.IBM_SEMERU`, campo REMOVIDO no Gradle 9 — e o
 * `expo prebuild` do SDK 56 gera justamente um wrapper Gradle 9.3.1. O build
 * morre na configuração, antes de compilar qualquer coisa:
 *
 *   Class org.gradle.jvm.toolchain.JvmVendorSpec does not have member field
 *   'org.gradle.jvm.toolchain.JvmVendorSpec IBM_SEMERU'
 *
 * POR QUE NÃO A SAÍDA ÓBVIA
 * Baixar o Gradle para 8.14 (par natural do AGP 8.12) resolve o foojay e cria
 * outro impasse: o Gradle 8 não roda em JDK 25/26, e são os únicos JDKs desta
 * máquina (sistema 26, Android Studio 25) — "Unsupported class file major
 * version 70". Sem instalar um JDK 21, Gradle 9 é o único caminho, e aí o foojay
 * precisa subir. É por isso que a correção é esta, e não a troca de versão.
 *
 * POR QUE UM SCRIPT
 * A linha vive em node_modules, que `npm install` reescreve. Sem isto, o build
 * volta a quebrar do nada na próxima instalação e alguém perde a tarde de novo.
 * Idempotente: rodar duas vezes não faz mal, e não faz nada se a linha já estiver
 * correta ou se o arquivo não existir.
 *
 * QUANDO APAGAR
 * Quando o React Native publicar o plugin com foojay >= 1.0.0. Aí este script
 * passa a não encontrar o alvo e vira ruído — é seguro remover.
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..');
const alvo = join(raiz, 'node_modules/@react-native/gradle-plugin/settings.gradle.kts');

if (!existsSync(alvo)) {
  console.log('[foojay] plugin do RN não encontrado — nada a fazer.');
  process.exit(0);
}

const antes = readFileSync(alvo, 'utf8');
const depois = antes.replace(
  /(id\("org\.gradle\.toolchains\.foojay-resolver-convention"\)\.version\(")0\.[0-9]+\.[0-9]+("\))/,
  '$11.0.0$2',
);

if (antes === depois) {
  console.log('[foojay] já está em versão compatível com Gradle 9 — nada a fazer.');
} else {
  writeFileSync(alvo, depois);
  console.log('[foojay] atualizado para 1.0.0 (compatibilidade com Gradle 9).');
}

// ─────────────────────────────────────────────────────────────────────────────
// 2) JDK do Gradle
//
// O AGP 8.12 (que o RN 0.85 usa) NÃO roda em JDK 25/26. Falha primeiro no `jlink`
// do `core-for-system-modules.jar` e depois no `configureCMakeDebug`, com uma
// mensagem que não ajuda em nada: "A restricted method in java.lang.System has
// been called". Como o Java padrão desta máquina é o 26, o build só passa se o
// Gradle for apontado explicitamente para um JDK 21.
//
// Baixar o Gradle não resolve: o 8.x, par natural do AGP 8.12, não roda em JDK
// 25/26 ("Unsupported class file major version 70"). Por isso Gradle 9 + JDK 21.
//
// Escrevemos em `android/gradle.properties`, que o `expo prebuild` REGENERA — e é
// exatamente por isso que isto mora aqui e não numa edição manual: sem o script, o
// próximo prebuild apaga a linha e o build volta a quebrar. O Java do SISTEMA não
// é tocado; só este build muda de JDK.
const gradleProps = join(raiz, 'apps/mobile/android/gradle.properties');
const JDKS = ['/usr/lib/jvm/java-21-openjdk', '/usr/lib/jvm/java-17-openjdk'];

if (existsSync(gradleProps)) {
  const jdk = JDKS.find((d) => existsSync(d));
  const conteudo = readFileSync(gradleProps, 'utf8');
  if (!jdk) {
    console.log('[gradle] nenhum JDK 21/17 encontrado — o build nativo vai falhar em JDK 25+.');
  } else if (conteudo.includes('org.gradle.java.home')) {
    console.log('[gradle] java.home já configurado — nada a fazer.');
  } else {
    writeFileSync(gradleProps, `${conteudo.trimEnd()}\n\n# AGP 8.12 não roda em JDK 25/26 (ver scripts/corrigir-foojay.mjs).\norg.gradle.java.home=${jdk}\n`);
    console.log(`[gradle] java.home apontado para ${jdk}.`);
  }
}
