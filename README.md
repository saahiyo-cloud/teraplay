# TeraPlay

TeraPlay is a web-based video player for streaming and downloading videos resolved from TeraBox share links. It pairs a React + Vite frontend with an Express + Redis backend that manages user auth, watch history/progress, public sharing, and server-side TeraBridge API proxying.

## Features

- **HLS Streaming & Direct Fallback**: Adaptive bitrate HLS playback via `hls.js` with automatic fallback to direct MP4 streams when needed.
- **Automatic Stale URL Re-resolution**: Re-resolves expired signed stream URLs on replay or `401`/`403`/`410` responses.
- **Cloud Sync (Redis)**: Syncs library, watch history, playback progress, settings, and public share links across devices.
- **Privacy-First Defaults**: Sharing imported videos to the public Discover feed is off by default (`Settings -> Privacy`).
- **Share Links**: Supports direct playback of shared `/?id=<videoId>` links for both signed-in and logged-out recipients.
- **Keyboard Shortcuts**: `Space` (play/pause), `ArrowLeft`/`ArrowRight` (seek ±10s), `ArrowUp`/`ArrowDown` (volume), `F` (fullscreen), `M` (mute), `?` (shortcuts overlay).

## Tech Stack

- **Frontend**: React 18, Vite, Tailwind CSS v4, React Router v7, HLS.js, Lucide React
- **Backend**: Node.js, Express 5, Redis (`ioredis`), JWT (`jsonwebtoken`), `bcryptjs`

## Configuration & Environment

Backend environment variables (`server/.env`, see [server/.env.example](server/.env.example)):

```env
PORT=4010
REDIS_URL=redis://127.0.0.1:6379/1
JWT_SECRET=replace-with-a-long-random-secret
JWT_TTL=30d
TERABRIDGE_BASE=https://ship.biz.id
TERABRIDGE_API_KEY=your_terabridge_api_key
```

Frontend requests to `/backend/*` are proxied to the API server in both [vite.config.js](vite.config.js) and [nginx.conf](nginx.conf). `TERABRIDGE_API_KEY` stays strictly on the backend.

## Getting Started

### 1. Install Dependencies
```bash
npm install
npm --prefix server install
```

### 2. Start Redis & Run Locally
```bash
npm run dev:redis
npm run dev
```

### 3. Lint, Test & Production Build
```bash
npm run lint
npm test
npm run build
```
