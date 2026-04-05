const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');

const isWatch = process.argv.includes('--watch');

async function build() {
  // 1. Bundle the main plugin code (sandbox)
  const codeCtx = await esbuild.context({
    entryPoints: ['src/code.ts'],
    bundle: true,
    format: 'iife',
    target: 'es2017',
    outfile: 'dist/code.js',
    logLevel: 'info',
  });

  // 2. Bundle the UI code and inline into HTML
  const uiCtx = await esbuild.context({
    entryPoints: ['src/ui.ts'],
    bundle: true,
    format: 'iife',
    target: ['chrome58', 'firefox57', 'safari11'],
    write: false,
    minify: !isWatch,
    logLevel: 'info',
    plugins: [
      {
        name: 'inline-html',
        setup(build) {
          build.onEnd((result) => {
            if (result.errors.length > 0) return;

            const jsCode = result.outputFiles?.[0]?.text ?? '';
            const htmlTemplate = fs.readFileSync(
              path.join(__dirname, 'src', 'ui.html'),
              'utf8'
            );

            const finalHtml = htmlTemplate.replace(
              '<!-- SCRIPT_INJECT -->',
              `<script>${jsCode}</script>`
            );

            fs.mkdirSync('dist', { recursive: true });
            fs.writeFileSync(path.join('dist', 'ui.html'), finalHtml);
            console.log('  dist/ui.html built');
          });
        },
      },
    ],
  });

  if (isWatch) {
    await codeCtx.watch();
    await uiCtx.watch();
    console.log('Watching for changes...');
  } else {
    await codeCtx.rebuild();
    await uiCtx.rebuild();
    await codeCtx.dispose();
    await uiCtx.dispose();
  }
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});
