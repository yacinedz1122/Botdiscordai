import path from 'node:path';
import esbuild from 'esbuild';
import type { ForgeVirtualFile } from '../discordForge.ts';
import type { WebAssetsBundle } from './webAssetSourcer.ts';

function normalizeRel(p: string): string {
  return path.posix.normalize(p.replace(/\\/g, '/').replace(/^\.\//, '')).replace(/^\/+/, '');
}

/**
 * Bundles a multi-file Three.js / HTML5 web game into a single self-contained `PLAY_DIRECTLY.html`
 * that runs immediately on double-click (ZERO localhost, ZERO Python HTTP server required!).
 */
export async function buildStandalonePlayableHtml(params: {
  title: string;
  files: ForgeVirtualFile[];
  entryFile: string;
  webAssets?: WebAssetsBundle;
}): Promise<ForgeVirtualFile | null> {
  const htmlFile =
    params.files.find((f) => f.path.toLowerCase() === params.entryFile.toLowerCase() && /\.html?$/i.test(f.path)) ||
    params.files.find((f) => /^index\.html?$/i.test(f.path)) ||
    params.files.find((f) => /\.html?$/i.test(f.path));

  if (!htmlFile) return null;

  const fileMap = new Map<string, string>();
  for (const f of params.files) {
    if (f.encoding === 'base64') continue;
    fileMap.set(normalizeRel(f.path), f.content);
  }

  let html = htmlFile.content;

  // 1) Inline all local stylesheet <link rel="stylesheet" href="..."> tags
  html = html.replace(
    /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*>/gi,
    (full, href: string) => {
      if (/^https?:\/\//i.test(href) || /^data:/i.test(href)) return full;
      const css = fileMap.get(normalizeRel(href));
      if (!css) return full;
      return `<style data-inlined="${href}">\n${css}\n</style>`;
    }
  );
  html = html.replace(
    /<link\b[^>]*href=["']([^"']+)["'][^>]*rel=["']stylesheet["'][^>]*>/gi,
    (full, href: string) => {
      if (/^https?:\/\//i.test(href) || /^data:/i.test(href)) return full;
      const css = fileMap.get(normalizeRel(href));
      if (!css) return full;
      return `<style data-inlined="${href}">\n${css}\n</style>`;
    }
  );

  // 2) Ensure Three.js importmap exists if any script imports 'three'
  const usesThree = params.files.some(
    (f) => /\.(js|mjs)$/i.test(f.path) && /from\s+['"]three/.test(f.content)
  );
  if (usesThree && !/type=["']importmap["']/i.test(html)) {
    const importMapTag = `<script type="importmap">{"imports":{"three":"https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"}}</script>`;
    html = /<head[^>]*>/i.test(html)
      ? html.replace(/<head([^>]*)>/i, `<head$1>\n${importMapTag}`)
      : `${importMapTag}\n${html}`;
  }

  // 3) Inject embedded web textures & sourced 3D models/animations registry (zero localhost fetch!)
  if (params.webAssets) {
    const payload = {
      textures: Object.fromEntries(params.webAssets.textures.map((t) => [t.slot, t.dataUrl])),
      models: params.webAssets.models.map((m) => ({
        id: m.id,
        category: m.category,
        name: m.name,
        url: m.url,
        format: m.format,
        animations: m.animations || [],
      })),
      animations: params.webAssets.animations.map((a) => ({
        id: a.id,
        name: a.name,
        url: a.url,
        animations: a.animations || [],
      })),
    };
    const injectScript = `<script>window.__TIRO_WEB_ASSETS__ = ${JSON.stringify(payload)};</script>`;
    html = /<head[^>]*>/i.test(html)
      ? html.replace(/<head([^>]*)>/i, `<head$1>\n${injectScript}`)
      : `${injectScript}\n${html}`;
  }

  // 4) Bundle local <script type="module" src="..."> using esbuild virtual filesystem
  const scriptMatches = Array.from(
    html.matchAll(/<script\b[^>]*type=["']module["'][^>]*src=["']([^"']+)["'][^>]*>\s*<\/script>/gi)
  );

  for (const match of scriptMatches) {
    const fullTag = match[0];
    const src = match[1];
    if (/^https?:\/\//i.test(src) || /^data:/i.test(src)) continue;
    const entryNorm = normalizeRel(src);
    if (!fileMap.has(entryNorm)) continue;

    try {
      const virtualPlugin: esbuild.Plugin = {
        name: 'tiro-virtual-fs',
        setup(build) {
          build.onResolve({ filter: /.*/ }, (args) => {
            if (args.path === 'three' || args.path.startsWith('three/')) {
              return { path: args.path, external: true };
            }
            if (/^https?:\/\//i.test(args.path)) {
              return { path: args.path, external: true };
            }
            if (args.kind === 'entry-point') {
              return { path: entryNorm, namespace: 'tiro-mem' };
            }
            if (args.path.startsWith('.')) {
              const dir = path.posix.dirname(args.importer);
              const candidate = normalizeRel(path.posix.join(dir, args.path));
              if (fileMap.has(candidate)) return { path: candidate, namespace: 'tiro-mem' };
              if (fileMap.has(`${candidate}.js`)) return { path: `${candidate}.js`, namespace: 'tiro-mem' };
              if (fileMap.has(`${candidate}.mjs`)) return { path: `${candidate}.mjs`, namespace: 'tiro-mem' };
            }
            return { path: args.path, external: true };
          });
          build.onLoad({ filter: /.*/, namespace: 'tiro-mem' }, (args) => {
            const contents = fileMap.get(args.path);
            if (typeof contents !== 'string') {
              return { errors: [{ text: `Missing virtual module: ${args.path}` }] };
            }
            return { contents, loader: 'js', resolveDir: path.posix.dirname(args.path) || '.' };
          });
        },
      };

      const bundled = await esbuild.build({
        entryPoints: [entryNorm],
        bundle: true,
        format: 'esm',
        target: 'es2022',
        write: false,
        minify: false,
        external: ['three', 'three/*'],
        plugins: [virtualPlugin],
      });

      const outJs = bundled.outputFiles?.[0]?.text || '';
      if (outJs.trim()) {
        // Avoid accidental </script> termination inside string literals
        const safeJs = outJs.replace(/<\/script/gi, '<\\/script');
        html = html.replace(
          fullTag,
          `<script type="module" data-bundled-from="${entryNorm}">\n${safeJs}\n</script>`
        );
      }
    } catch {
      // If a generated module has syntax/runtime issues, leave original tag so project ZIP still builds cleanly
    }
  }

  return {
    path: 'PLAY_DIRECTLY.html',
    content: html,
    encoding: 'utf8',
  };
}
