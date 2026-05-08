# Studlyf Node Backend

This folder contains a new Node.js + MongoDB backend that covers the auth flow used by the frontend:

- signup
- login
- auth session lookup
- forgot password
- reset password
- institution role promotion
- CORS support for the deployed domains and localhost

## Run locally

```bash
npm install
npm run dev
```

## Render setup

Use this folder as the Render root directory.

- **Root Directory**: `backend-nodejs`
- **Build Command**: `npm install`
- **Start Command**: `npm start`

## Environment variables

Copy `.env.example` to `.env` and fill in your real values.

Important variables:

- `MONGO_URL`
- `DB_NAME`
- `JWT_SECRET`
- `FRONTEND_URL`
- `ADDITIONAL_CORS_ORIGINS`
- `ALLOW_ORIGIN_REGEX`
- `BOOTSTRAP_ADMIN_EMAIL`
- `BOOTSTRAP_ADMIN_PASSWORD`

## CORS

The backend allows:

- `*.holistichealervedika.com`
- `*.onrender.com`
- `*.vercel.app`
- `*.studlyf.in`
- `localhost` and `127.0.0.1` on any port

You can override or extend this with `ALLOW_ORIGIN_REGEX`.

Example:

```text
ALLOW_ORIGIN_REGEX=^https?://([^.]+\.)*(holistichealervedika\.com|onrender\.com|vercel\.app|studlyf\.in)(:\d+)?$|^https?://(localhost|127\.0\.0\.1)(:\d+)?$
```

## Frontend compatibility

The frontend already calls:

- `POST /api/auth/signup`
- `POST /api/auth/login`
- `GET /api/auth/me`
- `POST /api/auth/forgot-password`
- `POST /api/auth/reset-password`

This backend returns `access_token` and `user` in the shape the React auth context expects.

## Smoke test

```bash
npm run smoke:test
```

## Note

If you pasted real secrets into chat or a shared file, rotate them before deploying.
