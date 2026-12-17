# Weekly Bullet Journal

A minimalist digital weekly bullet journal built with [React](https://react.dev/) and [Vite](https://vite.dev/).

Data is stored in localStorage — don't store any sensitive data.

## Moving browsers

Notes stay in the browser you have open. To move them from Arc to Dia, or to any other browser:

1. In the browser that has your notes, choose **Settings**, then **Export**.
2. In the other browser, open the journal, choose **Settings**, and choose that file.
3. **Merge notes** keeps notes that exist only in the browser you are importing into. **Replace** makes this browser match the file and deletes notes the file does not contain.

Forked from Bastian Allgeier's [Bullet Journal](https://github.com/bastianallgeier/bulletjournal).

## Getting Started

```bash
pnpm install
pnpm dev
```

Open http://localhost:5173 in your browser.

This project uses [pnpm](https://pnpm.io/). If you don't have it, enable via Corepack: `corepack enable`.

## Scripts

| Command | Description |
|---------|-------------|
| `pnpm dev` | Start development server with HMR |
| `pnpm build` | Build for production (output in `dist/`) |
| `pnpm preview` | Preview production build locally |
| `pnpm test` | Run unit tests once |
| `pnpm test:watch` | Run unit tests in watch mode |

## Todo

- [x] Add week switcher
- [x] Settings
- [ ] Year switcher
- [x] Import/Export data
