// Settings for `npx web-ext lint`, `build` and `run` (picked up automatically).
// Only the extension itself and LICENSE go into the package; tests, docs and repository
// files stay out. test/check_package.py verifies the result after `npm run build`.
export default {
  ignoreFiles: [
    'test',
    'docs',
    '.github',
    '**/*.md',
    'package.json',
    'package-lock.json',
    'web-ext-config.mjs',
    'web-ext-artifacts',
    '.editorconfig',
    '.gitattributes',
    '.gitignore',
    'node_modules',
    '**/__pycache__',
    'venv',
    '**/*.log',
  ],
  build: {
    overwriteDest: true,
    filename: 'video-turbo-{version}.zip',
  },
};
