import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import type { Plugin } from 'vite';

/**
 * Writes sw.js into the build, listing every file of the build so the service worker can save the
 * whole game on first visit (the 3D battle chunk included). The version is a hash of that list, so
 * each new build becomes a new cache and old ones are cleared.
 * No plugin package needed: about thirty lines instead of a dependency.
 */
export function pwa(): Plugin {
  let publicDir = 'public';
  return {
    name: 'irondune-pwa',
    apply: 'build',
    configResolved(c) {
      publicDir = c.publicDir;
    },
    generateBundle(_opts, bundle) {
      const files = new Set<string>(['./', './index.html']);
      for (const name of Object.keys(bundle)) if (!name.endsWith('.map') && name !== 'index.html') files.add(`./${name}`);
      const walk = (dir: string): void => {
        for (const f of readdirSync(dir)) {
          const p = join(dir, f);
          if (statSync(p).isDirectory()) walk(p);
          else files.add(`./${relative(publicDir, p).split('\\').join('/')}`);
        }
      };
      try {
        walk(publicDir);
      } catch {
        /* no public folder */
      }
      const list = [...files].sort();
      const version = createHash('sha1').update(list.join('\n')).digest('hex').slice(0, 10);
      const template = readFileSync(new URL('./sw.template.js', import.meta.url), 'utf8');
      const source = template.replace('__VERSION__', version).replace('__PRECACHE__', JSON.stringify(list, null, 2));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}
