// Written at build time by modules/license-notices.ts; not present under `nuxt dev`.
export const NPM_LICENSES_PATH = '/npm-licenses.json';

export interface NpmLicense {
  name: string;
  versions: string[];
  license: string;
  text: string;
}
