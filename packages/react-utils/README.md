# React-utils

These are personal utils and experiments as part of personal projects. Features might come and go without warning. If you like some stuff, I recommend to vendor it rather than depending of this package.

## Entry points

| Import path                         | Where it runs                          | Contents                                                       |
| ----------------------------------- | -------------------------------------- | -------------------------------------------------------------- |
| `@prncss-xyz/react-utils`           | Anywhere, browser included             | Components, hooks, store, and other runtime-agnostic utilities |
| `@prncss-xyz/react-utils/node`      | Node, through a bundler                | Code that needs Node APIs or Node-only packages                |
| `@prncss-xyz/react-utils/vite`      | Plain Node, including `vite.config.ts` | Vite plugins and helpers used to configure Vite                |
| `@prncss-xyz/react-utils/reset.css` | Imported as a stylesheet               | A CSS reset                                                    |

Choose the entry point for a new export by these rules:

- **Root:** must not import Node APIs (`node:*`) or Node-only packages, so browser bundles stay clean.
- **`./node`:** for anything that requires Node, such as `node:fs` or `sharp`. It may import CSS, so it only loads through a bundler (for example, server components built by Vite), not in plain Node.
- **`./vite`:** for anything that can configure Vite. Vite loads its config through plain Node, which cannot import CSS, so nothing reachable from this entry may import a `.css` file.
