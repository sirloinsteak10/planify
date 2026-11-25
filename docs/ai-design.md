# Planify AI — Design

Validated design for quick chat + slideshow on Planify (Approach A).

## Understanding summary

- **What:** Floating AI quick chat + dedicated `#ai` page; general Q&A and quick slideshows (Status / Standup / Free).
- **Why:** Ask or generate a short deck without leaving Planify.
- **Who:** Luna IT / Planify operators.
- **Constraints:** Static SPA + tiny VPS proxy holding a Gemini API key; **no** Planify tasks, projects, purchases, or Google Calendar data sent to the model.
- **Non-goals (v1):** Data-aware answers from live Planify storage; cloud chat history; PDF export.

## Assumptions

- Gemini via Node service on the Planify VPS (`127.0.0.1:3101`), proxied at `/api/ai/`.
- Prompt/brief only in request bodies.
- Chat + last deck persisted in browser `localStorage` only.
- Single-user / small-team traffic; graceful degradation if AI is down.

## Decision log

| Decision | Choice | Why |
|---|---|---|
| Approach | A — UI + VPS Gemini proxy | Key stays server-side |
| Surfaces | Floating panel + `#ai` page | Always reachable + roomier workspace |
| Modes | Chat + Slideshow | Confirmed scope |
| Slide styles | Status / Standup / Free | User picks per request |
| Data to model | Prompt only | Privacy choice |
| Storage | `planify-ai-chat`, `planify-ai-deck` | Session convenience, no cloud |
| Secrets | `GEMINI_API_KEY` on VPS | Not in git / public config |

## Architecture

1. **Planify UI** — floating button + `#ai` view; Chat / Slides tabs; deck Present mode.
2. **Nginx** — `location /api/ai/` → `http://127.0.0.1:3101/`.
3. **AI service** — Node HTTP server; Gemini generateContent; rate limit; JSON slide schema.

### Endpoints

- `POST /api/ai/chat` → `{ message, history? }` → `{ reply }`
- `POST /api/ai/slides` → `{ brief, style }` → `{ title, slides: [{ heading, bullets[] }] }`
- `GET /api/ai/health` → `{ ok, model? }`

### Failure

Proxy/Gemini errors surface as “AI unavailable” in the panel; rest of Planify keeps working.

## Implementation plan

1. Add `docs/ai-design.md` (this file).
2. Add `ai-server/` (Node proxy + env example + systemd unit example).
3. Update `deploy/nginx-planify.conf` for `/api/ai/`.
4. Add AI nav, `#ai` section, floating panel, chat + slideshow UI in `index.html`.
5. Deploy frontend + service; set `GEMINI_API_KEY` on the VPS; smoke-test.

## Test plan

- [ ] Floating AI opens/closes (Esc); works from Home and Tasks.
- [ ] Chat round-trip via `/api/ai/chat`.
- [ ] Slides for Status / Standup / Free; Prev / Next / Present.
- [ ] Kill AI service → UI error only.
- [ ] Network tab: request body has no Planify task/calendar payload.
- [ ] Refresh restores chat/deck from `localStorage`.
