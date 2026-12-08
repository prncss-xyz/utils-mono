/**
 * Exports that can configure Vite. Vite loads its config through plain Node,
 * which cannot import CSS, so no module reachable from this entry may import a
 * `.css` file.
 *
 * @module
 */
export * from './vite/inject-webfont-to-css'
export * from './basePath'
