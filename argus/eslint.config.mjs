// Argus's own TypeScript and JavaScript: ESLint's and typescript-eslint's recommended rules (`npm run lint`).
// api-contracts/ has its own (its `npm run lint`).
import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['api-contracts/', 'node_modules/', 'target/'] },
  js.configs.recommended,
  tseslint.configs.recommended,
  { languageOptions: { globals: globals.node } },
);
