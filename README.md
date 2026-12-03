# Panahon Website

## Live Sites

- Main: [https://panahon.observatory.ph](https://panahon.observatory.ph)
- Mirror: [https://habagat.observatory.ph](https://habagat.observatory.ph)

## Requirements

- pnpm (preferred) / yarn / npm
- podman or docker (for deployment)
- Prisma CLI (`prisma`)
- Mapbox account for map visualizations

## Getting Started

### 1. Clone the Repository

```sh
git clone <repo-url>
cd <repo-directory>
```

### 2. Install Dependencies

```sh
pnpm install
```

### 3. Setup Database (with Prisma)

Configure your database URL in `.env` (`DATABASE_URL`).

```sh
prisma migrate dev
prisma generate
```

### 4. Development Server

```sh
pnpm dev
```

Access at: `http://localhost:<APP_PORT>`

## Production Build & Deployment

For production, use either Podman (preferred) or Docker for deployment.

```sh
./scripts/deploy-container.sh -U <registry-user>            # local build
./scripts/deploy-container.sh -U <registry-user> --push      # build and push
```

### Versioning

Versions follow semver and are bumped in the same push as the change, before
building an image:

| Change                                             | Bump |
| -------------------------------------------------- | ---- |
| `fix:`, `perf:`                                    | patch |
| `feat:`                                            | minor |
| breaking change (`!` / `BREAKING CHANGE`)          | major |
| `chore:`, `docs:`, `style:`, `test:`, `refactor:`  | none |

`./scripts/release.sh` performs the standard flow: bump `package.json`, commit
it unsigned, and tag `vX.Y.Z`.

```sh
./scripts/release.sh patch                              # bump + commit + tag
./scripts/release.sh patch --push                       # also push branch and tag
./scripts/release.sh patch --push --deploy -U yohlime   # also build/push image
```

`./scripts/bump-version.sh patch|minor|major` remains available for a bare bump
(add `--commit` to commit unsigned, `--tag` to also create `vX.Y.Z`).

Image tags are `<version>-<short-sha>`, so every image maps to an exact commit.
`deploy-container.sh` reads the version from `HEAD` and warns when it has no
matching `v*` tag.

## Environment Configuration

Create a `.env` file at the root with the following required environment variables:

| Variable               | Description                                   | Example                                      |
| ---------------------- | --------------------------------------------- | -------------------------------------------- |
| `APP_HOST`             | Local IP/server bind address                  | `127.0.0.1`                                  |
| `APP_PORT`             | Server port                                   | `3000`                                       |
| `APP_SITE`             | Site URL including protocol                   | `http://127.0.0.1:3000`                     |
| `APP_RES_DIR`          | Path to static resources                      | `./public/resources`                         |
| `MAPBOX_TOKEN`         | Mapbox API token (for maps)                   | `<your_mapbox_token>`                        |
| `MAPBOX_TILESET`       | Mapbox tiletset                               | `<your_mapbox_tileset>`                      |
| `MAPBOX_SOURCE_LAYER`  | Tileset layer                                 | `<your_tileset_layer>`                       |
| `MAPBOX_ATTRIBUTE_KEY` | Layer attribute key                           | `<your_layer_attribute_key>`                 |
| `PUBLIC_API_URL`       | Panahon API URL                               | `https://pahanon.observatory.ph/data/api/v1` |
| `PANAHON_API_KEY`      | API key for the station observation proxy (runtime secret; set in the environment) | `<your_api_key>` |
| `DATABASE_URL`         | SQLite database file connection string        | `file:./panahon.db`                          |
| `BETTER_AUTH_SECRET`   | Secret key for Better Auth authentication     | `<your_better_auth_secret>`                  |
| `BETTER_AUTH_URL`      | Base URL for Better Auth backend              | `https://panahon.observatory.ph`             |
| `GOOGLE_CLIENT_ID`     | OAuth client ID for Google authentication     | `<your_google_client_id>`                    |
| `GOOGLE_CLIENT_SECRET` | OAuth client secret for Google authentication | `<your_google_client_secret>`                |

> **Note:** Never commit `.env` files or secrets to version control.

### Forecast explorer maps

The Atmosphere, Ocean and Renewables views use Mapbox GL JS and the same Mapbox
Streets basemap as Quick View
when `MAPBOX_TOKEN` is set to a public Mapbox token beginning with `pk.`.
The public token is sent to the browser; never use a secret `sk.` token here.
Set the token in the frontend runtime/build environment and restart or rebuild
the frontend. Without a public token the forecast explorer uses its existing
MapLibre/OpenStreetMap basemap; other site pages may still require Mapbox.
Mapbox GL JS map loads are associated with the configured account and may
incur usage charges; review the account's limits and Mapbox pricing before
enabling it in production. A syntactically valid but expired or restricted
token must be corrected in Mapbox; the token prefix alone cannot verify access.

## Additional Notes

- Project uses [Astro](https://astro.build) with [Vue](https://vuejs.org/) integration.
- See [Prisma documentation](https://www.prisma.io/docs/) for advanced database workflows.
- For authentication setup and configuration, refer to the [Better-Auth documentation](https://better-auth.com/docs).
- A valid [Mapbox](https://www.mapbox.com/) token is required for map-related features.


The forecast map's shared station observation feed is cached in each frontend server process for 60 seconds. Concurrent misses share one upstream fetch; failed or malformed responses are not cached. After a failure, retries are held back for two seconds to limit upstream pressure. Browser responses remain `no-store`, so a refresh can see the newest server-cached feed. Each server replica maintains its own cache, and the observation timestamp remains the source's timestamp. Run `node --import tsx tools/benchmark-station-cache.ts` for a controlled comparison of no cache, TTL alone, TTL with request coalescing, and the production strategy across cold, warm, expired, outage, and recovery bursts. Its simulated upstream delay is not a production load test.
