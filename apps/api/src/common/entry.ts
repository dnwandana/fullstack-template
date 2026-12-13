import { realpathSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/**
 * Returns true when Node started the process with this module as the entry file.
 * import.meta.url holds the real path, so the entry path is resolved through symlinks too.
 */
export function isEntryModule(
  moduleUrl: string,
  entryPath: string | undefined = process.argv[1],
): boolean {
  if (entryPath === undefined) return false;
  try {
    return moduleUrl === pathToFileURL(realpathSync(entryPath)).href;
  } catch {
    // The entry path does not exist, so it cannot be this module.
    return false;
  }
}
