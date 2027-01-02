# RepoSwarm UI

RepoSwarm UI is a Next.js dashboard for managing and monitoring the AI-powered multi-repo architecture discovery platform.

## Features

- **Dashboard**: Real-time overview of system status, active workflows, and recent activity
- **Workflows**: Monitor and manage Temporal workflow executions
- **Repositories**: Configure and manage tracked repositories
- **Triggers**: Manually trigger investigations on single or multiple repositories
- **Wiki**: Browse the architecture docs written for each repository
- **Errors**: Failed, timed-out and terminated workflows among the newest 100 runs, with their error details
- **Connect CLI**: Install the CLI and create API tokens for it
- **Settings**: View the system settings (read only)

## Tech Stack

- **Framework**: Next.js 16+ (App Router)
- **Language**: TypeScript (strict mode)
- **Styling**: Tailwind CSS with dark theme
- **State Management**: React Query (TanStack Query)
- **Icons**: Lucide React
- **Backend Integration**: RepoSwarm API server, proxied under `/v1`

## Development

### Prerequisites

- Node.js 24
- npm or yarn
- A running RepoSwarm API server

### Environment Variables

Create a `.env.local` file with:

```bash
REPOSWARM_API_URL=http://api:3000
```

| Variable | Default | Description |
|----------|---------|-------------|
| `REPOSWARM_API_URL` | `http://api:3000` | URL of the RepoSwarm API server. Used to proxy `/v1/*` requests from the UI to the API in Docker Compose setups. |
| `API_BEARER_TOKEN` | unset | Bearer token for the API server. The `/v1` proxy adds it to a request that has no `Authorization` header. |

### Installation

```bash
npm install
```

### Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to view the application.

### Build

```bash
npm run build
```

### Production

```bash
npm start
```

## Docker

Pre-built images are published on every push to `main` that changes code (a change to docs alone publishes nothing):

```bash
docker pull ghcr.io/reposwarm/ui:latest
```

Or build locally:

```bash
docker build -t reposwarm-ui .
```

### Run Container

```bash
docker run -p 3000:3000 \
  -e REPOSWARM_API_URL=http://api:3000 \
  ghcr.io/reposwarm/ui:latest
```

Multi-arch images available: `linux/amd64` and `linux/arm64`.

## Server Routes

| Route | Method | Description |
|-------|--------|-------------|
| `/v1/*` | all | Proxy to the RepoSwarm API server (`REPOSWARM_API_URL`). Every page reads and writes through it. |
| `/api/health` | GET | Liveness only: always `{"status":"ok"}`. It checks no backend. For backend health use `/v1/health`. |

The old `/api/*` routes (workflows, trigger, repos, wiki, config) were removed. They talked to Temporal and DynamoDB directly with no sign-in. Use the same paths under `/v1` on the API server instead. The two `trigger` routes have new names there: `/v1/investigate/single` and `/v1/investigate/daily`.

## Project Structure

```
src/
├── app/                  # Next.js app router pages
│   ├── api/health/      # Liveness check
│   ├── v1/[...path]/    # Proxy to the API server
│   ├── workflows/       # Workflow pages
│   ├── repos/           # Repository management
│   ├── triggers/        # Manual triggers
│   ├── wiki/            # Wiki browser
│   ├── errors/          # Failed, timed-out and terminated workflows
│   ├── connect/         # CLI install and API tokens
│   └── settings/        # Settings page
├── components/          # React components
│   ├── ui/             # Reusable UI components
│   └── ...             # Feature components
├── lib/                # Utilities and clients
│   ├── api.ts          # Fetch helpers for /v1
│   └── types.ts        # TypeScript types
├── hooks/              # Custom React hooks
└── proxy.ts            # Refuses /v1 paths with bad percent-encoding (400)
```

## Architecture

The UI communicates with:

1. **RepoSwarm API Server** (`/v1/*`, proxied by `src/app/v1/[...path]/route.ts` to `REPOSWARM_API_URL`) - for repository management, workflows, investigation triggers, wiki and results.

The UI does not talk to Temporal or DynamoDB itself; the API server does.

## License

MIT

## Ecosystem

| Project | Docker Image |
|---------|-------------|
| [reposwarm](https://github.com/reposwarm/reposwarm) (worker) | `ghcr.io/reposwarm/worker:latest` |
| [reposwarm-api](https://github.com/reposwarm/reposwarm-api) | `ghcr.io/reposwarm/api:latest` |
| **reposwarm-ui** (this repo) | `ghcr.io/reposwarm/ui:latest` |
| [reposwarm-cli](https://github.com/reposwarm/reposwarm-cli) | — (binary install) |
| [reposwarm-askbox](https://github.com/reposwarm/reposwarm-askbox) | `ghcr.io/reposwarm/askbox:latest` |

All Docker images are multi-arch (`linux/amd64` + `linux/arm64`), published automatically on every push to `main` that changes code (a change to docs alone publishes nothing).
