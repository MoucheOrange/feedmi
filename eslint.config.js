// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'tests/*', 'supabase/*'],
  },
  {
    rules: {
      // Règles du React Compiler, qui n'est pas activé dans FeedMi. Les gestes de la grille lisent
      // l'état courant par une référence mise à jour à chaque rendu (rappels exécutés hors React) :
      // ces tournures sont voulues. À revoir le jour où le compilateur sera activé.
      'react-hooks/refs': 'warn',
      'react-hooks/purity': 'warn',
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/preserve-manual-memoization': 'warn',
      // TypeScript vérifie déjà les exports (cette règle se trompe sur expo-notifications).
      'import/namespace': 'off',
    },
  },
]);
