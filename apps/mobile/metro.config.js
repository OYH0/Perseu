// Metro config para monorepo (Expo + npm workspaces).
// Permite que o app resolva e transpile pacotes do workspace (ex: @churrascaria/shared).
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');

const config = getDefaultConfig(projectRoot);

// 1. Observa a raiz do monorepo (onde vivem os packages compartilhados)
config.watchFolders = [workspaceRoot];

// 2. Resolve módulos tanto no app quanto na raiz do workspace.
//    Mantém o lookup hierárquico ligado para achar deps aninhadas
//    (ex.: @expo/metro-runtime sob expo-router/node_modules em monorepo).
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];

module.exports = config;
