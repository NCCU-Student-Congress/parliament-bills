import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { addVitePlugin, defineNuxtModule } from 'nuxt/kit';
import { NPM_LICENSES_PATH, type NpmLicense } from '../shared/types/npmLicense';

// The shape both Vite's and Nitro's Rollup hand to generateBundle, without depending on either.
type Bundle = Record<
  string,
  { type: 'chunk' | 'asset'; modules?: Record<string, { renderedLength: number }> }
>;

const PERMISSIVE = new Set([
  'MIT',
  'ISC',
  '0BSD',
  'Zlib',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
]);

// Lists every npm package whose code ends up in the client, SSR or Worker bundles, with its
// license text, and publishes it next to the site for the 開源授權聲明 page.
export default defineNuxtModule({
  meta: { name: 'license-notices' },
  setup(_options, nuxt) {
    if (nuxt.options.dev) return;

    const packageDirs = new Set<string>();
    const collect = (bundle: Bundle) => {
      for (const chunk of Object.values(bundle)) {
        for (const [id, module] of Object.entries(chunk.modules ?? {})) {
          const dir = packageDir(id);
          if (dir && module.renderedLength > 0) packageDirs.add(dir);
        }
      }
    };

    addVitePlugin({
      name: 'license-notices:collect',
      apply: 'build',
      generateBundle: (_output, bundle) => collect(bundle),
    });
    nuxt.hook('nitro:init', (nitro) => {
      nitro.hooks.hook('rollup:before', (_nitro, config) => {
        config.plugins = [
          config.plugins,
          { name: 'license-notices:collect', generateBundle: (_output, bundle) => collect(bundle) },
        ];
      });
      nitro.hooks.hook('compiled', async () => {
        // Global CSS such as Tailwind's preflight is inlined by PostCSS, outside the module graph.
        for (const css of nuxt.options.css) {
          const dir = packageDir(css);
          if (dir) packageDirs.add(dir);
        }
        const licenses = describePackages(packageDirs);
        for (const { name, license } of licenses) {
          const ids = (license.match(/[\w.+-]+/g) ?? []).filter(
            (id) => id !== 'AND' && id !== 'OR',
          );
          if (!ids.length || !ids.every((id) => PERMISSIVE.has(id))) {
            console.warn(`[license-notices] ${name} uses ${license}; check its terms.`);
          }
        }
        await writeFile(
          join(nitro.options.output.publicDir, NPM_LICENSES_PATH),
          JSON.stringify(licenses),
        );
      });
    });
  },
});

function packageDir(id: string): string | null {
  // The greedy prefix picks the innermost node_modules, i.e. the package pnpm resolved.
  const path = id.replace(/^\0/, '').replace(/\?.*$/, '');
  return path.match(/^(.*\/node_modules\/(?:@[^/]+\/)?[^/.][^/]*)\//)?.[1] ?? null;
}

function describePackages(dirs: Set<string>): NpmLicense[] {
  // Packages bundled at several versions share one entry when their license text is the same.
  const entries = new Map<string, NpmLicense>();
  for (const dir of dirs) {
    const pkgPath = join(dir, 'package.json');
    if (!existsSync(pkgPath)) continue;
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
    const file = readdirSync(dir).find((name) => /^(licen[cs]e|copying)(\.|$)/i.test(name));
    const text = file ? readFileSync(join(dir, file), 'utf8').trim() : '';
    const license = typeof pkg.license === 'string' ? pkg.license : (pkg.license?.type ?? '');
    const key = `${pkg.name}\n${text}`;
    const entry = entries.get(key);
    if (entry) {
      if (!entry.versions.includes(pkg.version)) entry.versions.push(pkg.version);
    } else {
      entries.set(key, { name: pkg.name, versions: [pkg.version], license, text });
    }
  }
  return [...entries.values()]
    .map((entry) => ({ ...entry, versions: entry.versions.sort() }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
