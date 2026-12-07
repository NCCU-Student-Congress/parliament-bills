// The passkey plugin's WebAuthn library reaches tsyringe, which throws on import unless
// Reflect.getMetadata exists. Workers has no such global, and plugins load before the route chunks
// that import Better Auth. nuxt.config.ts marks the package as having side effects so the build
// keeps this import.
import 'reflect-metadata';

export default defineNitroPlugin(() => {});
