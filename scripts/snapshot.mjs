// Keep the personal snapshot separate from the GitHub Pages artifact.
import { build } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';

const { output } = await build({
  mode: 'snapshot',
  build: {
    write: false,
    manifest: false,
    cssCodeSplit: false,
    assetsInlineLimit: () => true,
    rolldownOptions: { output: { codeSplitting: false } },
  },
});
const entry = output.find((x) => x.isEntry);
const styles = output.find((x) => x.fileName.endsWith('.css'));
const shell = output.find((x) => x.fileName === 'index.html');
if (!entry || !styles || !shell || output.length !== 3)
  throw new Error(
    'Unexpected snapshot assets: ' + output.map((x) => x.fileName).join(', ')
  );
const html = shell.source
  .replace(/<link[^>]+rel="(?:icon|stylesheet)"[^>]*>/g, '')
  .replace(
    /<script type="module"[^>]*><\/script>/,
    () =>
      '<style>' +
      styles.source +
      '</style><script type="module">' +
      entry.code.replace(/<\/script/gi, '<\\/script') +
      '</script>'
  );
await mkdir('snapshot', { recursive: true });
await writeFile('snapshot/running.html', html);
console.log('snapshot/running.html');
