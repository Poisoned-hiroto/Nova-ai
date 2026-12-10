# NOVA AI

A standalone multi-model AI workspace built with Next.js.

## Features
- Responsive AI workspace with no account or login requirement.
- OpenRouter free-model selector and single-model chat.
- Opt-in comparison of two selected models.
- Opt-in web search through OpenRouter.
- Gemini image analysis.
- Browser-local conversation history using localStorage.
- Markdown, code formatting, and image uploads.
- Provider API keys remain server-side.

## Environment variables

Add these variables in Vercel → Project → Settings → Environment Variables:

- `OPENROUTER_API_KEY` — from https://openrouter.ai/keys
- `GEMINI_API_KEY` — from https://aistudio.google.com/apikey
- `NEXT_PUBLIC_APP_URL` — deployed NOVA AI URL

No Supabase project or Supabase environment variables are required.

## Deploy / update

Vercel should automatically deploy each commit to `main`. Install dependencies with `npm install`; run locally with `npm run dev`.

For local development, copy `.env.example` to `.env.local` and fill in the provider values. Do not commit `.env.local` or real keys.

## Usage and cost controls

- Model comparison is disabled by default. When enabled, it sends at most two model requests per prompt.
- Web search is disabled by default and may incur separate provider charges.
- Comparison and web search are mutually exclusive in the current UI.
- Free model availability, rate limits, and provider quotas can change.
- Chat history is stored in the current browser only. It does not sync across devices and is cleared if the browser's site data is removed.
- Because login has been removed, the API endpoints are publicly callable. Keep provider quotas and billing limits enabled, and add an abuse-control layer before broad public promotion.
