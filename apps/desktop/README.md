# Perseu Desktop (Windows)

Aplicativo Windows do Perseu. É um **shell**: não empacota o front nem o banco —
abre o CRM servido pelo servidor do cliente (VPS, servidor local ou máquina da loja).

**Por que shell e não app offline:** o .exe nunca fica defasado em relação ao deploy
(atualizou o servidor, todo mundo já está na versão nova) e não existe uma segunda
cópia de regra de negócio para manter — ADR-010, "nada de lógica duplicada".

## Como o usuário usa

1. Instala com `Perseu-1.0.0-x64.exe` (ou roda `Perseu-1.0.0-portable.exe`, sem instalar).
2. Na 1ª execução, informa o endereço do servidor — ex.: `https://crm.suaempresa.com.br`
   ou, em rede local, `http://192.168.0.10`.
3. Pode trocar depois em **Arquivo → Configurar servidor**.

A configuração fica em `%APPDATA%\Perseu\config.json`.

## Gerar os instaladores

```bash
npm install                                   # na raiz do monorepo
npm run build:win -w @churrascaria/desktop    # gera em apps/desktop/release/
```

Saída:
- `Perseu-<versão>-x64.exe` — instalador NSIS (atalhos no menu iniciar e área de trabalho)
- `Perseu-<versão>-portable.exe` — executável único, sem instalação

## Notas de build (Windows)

- **Sem assinatura de código.** O SmartScreen vai avisar na primeira execução.
  Para produção, adquira um certificado (EV de preferência) e configure
  `CSC_LINK`/`CSC_KEY_PASSWORD` — o electron-builder assina sozinho.
- Se a extração do `winCodeSign` falhar com *"Cannot create symbolic link"*: o pacote
  traz symlinks de macOS e o Windows exige privilégio para criá-los. Soluções:
  ativar o **Modo de Desenvolvedor** do Windows, ou pré-extrair o cache sem a pasta
  `darwin` (foi o que fizemos: `7za x <cache>.7z -o<dir> -xr!darwin`).
- `app-builder-bin` está declarado como devDependency de propósito: o electron-builder
  roda `npm install` no diretório do app e **poda** pacotes não declarados — sem isso,
  o binário some no meio do próprio build.
- `electronVersion` está fixo no `build` porque, no monorepo, o electron fica *hoisted*
  na raiz e o builder não consegue inferir a versão.

## Estrutura

```
src/main.js         processo principal (janela, menu, config do servidor)
src/preload.js      ponte segura (contextIsolation ligado, sem Node na página)
src/configurar.html tela de 1ª execução / troca de servidor
src/erro.html       tela de falha de conexão, com "tentar novamente"
build/icon.ico      ícone do aplicativo
```
