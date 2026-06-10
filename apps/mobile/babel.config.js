module.exports = function (api) {
  api.cache(true);
  return {
    // Resolve o preset a partir do pacote `expo` (em monorepo ele pode ficar
    // aninhado em expo/node_modules e não ser encontrado pela resolução padrão).
    presets: [
      require.resolve('babel-preset-expo', {
        paths: [require.resolve('expo/package.json')],
      }),
    ],
  };
};
