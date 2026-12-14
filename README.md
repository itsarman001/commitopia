# Commitopia 🌱

> **Your code builds your world.**

Commitopia turns a developer's GitHub activity into a unique, interactive, procedurally generated isometric world. Enter a GitHub username and watch your repositories become buildings, your consistency grow forests, and your stars become landmarks.

Every developer gets a different world. The same developer always gets the same world.

![A sample Commitopia island generated from the @octocat fixture](./public/sample-world-island.png)

---

## How it works

1. Enter a GitHub username on the landing page.
2. A server-side API route fetches contributions, repositories, languages, stars and forks.
3. The data is normalized into a single typed object.
4. A deterministic world-generation engine converts it into a world configuration (JSON).
5. PixiJS renders the world as an interactive isometric scene.
6. Explore it, click buildings for repo details, then download or share it as an image.

```mermaid
flowchart TD
    A[User enters GitHub username]
    B[Next.js API route]
    C[GitHub GraphQL API]
    D[GitHub REST API]
    E[Normalize GitHub data]
    F[World Generation Engine]
    G[World Configuration JSON]
    H[PixiJS Renderer]
    I[Interactive Commitopia World]

    A --> B
    B --> C
    B --> D
    C --> E
    D --> E
    E --> F
    F --> G
    G --> H
    H --> I
```

---

## GitHub data → world elements

| GitHub data                | Generated element         |
| -------------------------- | ------------------------- |
| Total contributions        | Overall world development |
| Repositories               | Houses and buildings      |
| Repository size / activity | Building size             |
| Programming languages      | Building appearance       |
| Contribution streak        | Trees and vegetation      |
| Stars                      | Special landmarks         |
| Forks                      | Community structures      |
| Active days                | Flowers and greenery      |

> These are game mechanics, not measurements of developer skill.

---

## Tech stack

| Technology                                   | Purpose                             |
| -------------------------------------------- | ----------------------------------- |
| [Next.js](https://nextjs.org)                | Application framework and API route |
| [TypeScript](https://www.typescriptlang.org) | Application logic                   |
| [Tailwind CSS](https://tailwindcss.com)      | Styling                             |
| [PixiJS](https://pixijs.com)                 | Interactive world rendering         |
| GitHub GraphQL API                           | Contribution data                   |
| GitHub REST API                              | Repositories and languages          |
| [Vercel](https://vercel.com)                 | Deployment                          |

**Stateless by design:** no database, no Redis, no background workers, no authentication.

---

## MVP features

- [x] Landing page with GitHub username input
- [x] Fetch public contribution data
- [x] Fetch repositories and programming languages
- [x] Deterministic world generation (same user, same world)
- [x] Interactive isometric rendering (pan and zoom)
- [x] Click a building to view repository info
- [x] Contribution statistics panel
- [x] Download the world as a watermarked PNG
- [x] Shareable `/world/[username]` links with dynamic OG previews
- [x] Copy-link and native share buttons

Out of scope for v1: user accounts, dashboards, saved profiles, social features.

---

## Getting started

### Prerequisites

- Node.js 20+
- A GitHub personal access token (no special scopes needed for public data)

### Setup

```bash
git clone https://github.com/itsarman001/commitopia.git
cd commitopia
pnpm install
```

Create a `.env.local` file:

```env
GITHUB_TOKEN=your_github_personal_access_token
```

> The token is only read on the server (API route). It is never exposed to the browser.

### Run

```bash
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) and enter any GitHub username.

---

## Project structure

```text
commitopia/
├── app/
│   ├── page.tsx                 # Landing page
│   ├── opengraph-image.tsx      # Landing OG image
│   ├── world/
│   │   ├── page.tsx             # World viewer (`?fixture=`, legacy `?username=`)
│   │   └── [username]/
│   │       ├── page.tsx         # Shareable world route
│   │       └── opengraph-image.tsx  # Per-user dynamic OG image
│   └── api/
│       ├── github/
│       │   └── route.ts         # Server-side GitHub data endpoint
│       └── world/
│           └── route.ts         # Validated WorldConfig + stats endpoint
│
├── components/
│   ├── landing/
│   ├── world/                   # Viewer, isometric/flat canvases, panels
│   └── ui/
│
├── lib/
│   ├── github/
│   │   ├── contributions.ts
│   │   ├── repositories.ts
│   │   └── languages.ts
│   │
│   ├── world-engine/
│   │   ├── generator.ts
│   │   ├── buildings.ts
│   │   ├── terrain.ts
│   │   ├── vegetation.ts
│   │   └── types.ts
│   │
│   └── render/                  # Projection, theme tokens, snapshots, OG preview/fonts, WorldRenderer
│
├── assets/
│   └── fonts/                   # Bundled OFL fonts for next/og (Young Serif, Karla)
│
└── public/
    ├── sample-world-island.png  # Landing-page sample hero
    └── assets/
        ├── buildings/
        ├── terrain/
        ├── trees/
        └── decorations/
```

---

## Design principles

- **Deterministic.** The seed is derived from the username, metrics and a `generatorVersion`, so refreshing never changes your world.
- **Pure engine.** The generator is a pure function (normalized data in, world JSON out), so it can be unit-tested without a browser or PixiJS.
- **Graceful edge cases.** Empty profiles, private contributions and very large accounts all produce a sensible world with a friendly message.
- **World first.** The UI uses a quiet paper-and-ink field-atlas palette and editorial type so the pixel world stays the focus.
- **Lightweight.** No infrastructure beyond Next.js and Vercel.

---

## Known limitations

- The GitHub contribution calendar covers at most one year per query.
- Private contributions only count if the user has enabled them on their profile.
- For accounts with many repositories, only the top N (by stars and recent activity) are shown.
- GitHub API rate limits apply; responses are cached briefly to reduce usage.

---

## Roadmap

See [docs/plan.md](./docs/plan.md) for the full phased build plan. Ideas after v1: time-window selection, day/night cycle, seasonal themes, and animated weather.

---

## Inspiration

- [Git Garden](https://gg.sumukh.art/) ([source](https://github.com/sumukhj1219/gg)) by [@sumukhj1219](https://github.com/sumukhj1219), which turns GitHub contributions into a miniature garden.

Commitopia takes a different direction (an isometric procedurally generated world driven by repositories, languages and stars) but is inspired by the same idea: make contribution history feel alive.

---

## Contributing

Issues and pull requests are welcome. Please open an issue first to discuss larger changes.

## License

TBD. Add a `LICENSE` file (MIT is a common choice) before publishing.

---

Made by [@itsarman001](https://github.com/itsarman001)
