# The Last Waltz — Implementation Checklist

Resume point for any future session. Keep this file current.

## Run it locally
1. Start Docker Desktop, then `npx supabase start` (applies `supabase/migrations/*`).
2. `.env` → `VITE_SUPABASE_URL=http://127.0.0.1:54321`, `VITE_SUPABASE_ANON_KEY=<anon key from npx supabase status>`.
3. `npm run dev` → http://localhost:5173
4. Organizer account: see `supabase/LOCAL_TESTING.md` (local only). In production: create a user in Supabase Auth, then
   `insert into public.organizers (user_id) values ('<auth user uuid>');`

## Architecture (decisions)
- **Hybrid 3D + 2D.** One persistent R3F canvas renders the current *place*; every real task (forms, voting, reading, admin) is a 2D ivory "Panel" (`src/components/ui.tsx`) — right-docked sheet on desktop, bottom sheet on phones. On phones the canvas switches to `frameloop="demand"` while a panel is open so typing stays instant.
- **Navigation** (`src/experience/Chrome.tsx`): top bar with Back + breadcrumb, labelled Menu drawer listing all destinations (role-aware: Register vs My Invitation; organizer link separate), phone tab bar (Home · Whispers · Vote · Register/My pass · Menu). URL is the source of truth; `travel()` (`src/experience/travel.ts`) choreographs camera push → veil → scene swap → arrival dolly.
- **3D never talks to the DB.** Shared state modules (`src/lib/whispers.ts`, `src/lib/awards.ts`) feed both 3D scenes and 2D panels.
- **Backend = Postgres RLS + SECURITY DEFINER RPCs** (atomic, server-authoritative). No Edge Functions needed so far; no service key in the frontend.
- **Guest auth = secret token** issued once at registration (only its SHA-256 is stored). QR secret ≠ token, so door staff can't vote as a guest.
- **Anonymity:** `whispers` has no guest/token/IP columns; timestamps truncated to the hour; rate limits use a salted, daily-rotating hash in `private.rate_buckets` (purged, never joined).

## Status
### Phase 1 — Creative foundation
- [x] Design tokens, fonts, film grain, plate buttons, paper surfaces
- [x] Procedural texture library (cobbles + normal map, limestone, rustication, zinc, marble, damask, parchment, walnut, velvet)
- [x] Paris street: Haussmann facades with recessed windows/surrounds/balconies/mansards, café, Morris column, lamps + volumetric cones, 3-layer lamp-lit rain, puddle ripples, petals, wet reflective street, distant city + Seine
- [x] Eiffel Tower: real profile, 4 legs merging at 2nd floor, arches, procedural AA lattice shader, platforms with windows, beacon, sparkle, mist glow
- [x] 3D invitation: hover tilt, seal glint, seal cracks with wax crumbs, flap opens, card slides, camera dolly, title reveal; CTA = same action
- [x] Grand Entrance hub: staircase, columns, chandeliers, doors-as-navigation, plaques (hub only), accessible door index
- [x] Grand Ballroom: reflective marble, parquet, stage + curtains, nominee portraits, trophy, sweeping spotlights, gold ballot token
- [x] Skip intro, reduced motion, 2D mode (no WebGL), quality toggle, error boundaries

### Phase 2 — Whispering Walls  ✅ verified against local Supabase
- [x] 3D room: damask walls, ~460 instanced letters, floating envelopes, writing desk, candles; up to 18 real approved letters pinned & clickable (fly to camera → reader)
- [x] Write flow (≤30 s): category (optional) → message → optional voice (MediaRecorder, ≤30 s, level meter) → "Seal my whisper" → wax-seal confirmation
- [x] Read tab: filters, live feed via Realtime, letter reader with folding animation, reactions, voice playback (signed URL, approved only), prev/next, Esc
- [x] DB: pending-by-default, auto-flags (phone/email/handle/threat/location), rate limits — **tested**
- [x] Moderation UI in /admin (approve/reject/feature/projector/schedule/voice) — curl-verified
- [ ] Private appreciation notes: backend + send/receive UI on /pass done; moderation in admin
- [x] Projector whisper wall (uses `on_projector` picks, else all approved) — browser-verified at 1920×1080

### Phase 3 — Core event
- [x] Registration panel (validation, optional photo, privacy note) → /pass — **tested on phone**
- [x] /pass: luxury pass, QR, save as PNG, live "ARRIVÉ·E" stamp (polls), `?t=` re-issue links, appreciation notes
- [x] Awards voting panel: status chips, nominees, one ballot, live results if enabled, reveal state — **tested; duplicate vote rejected server-side**
- [x] Admin control room (/admin): auth + organizer check, overview, QR check-in (+manual/code), guests (search, undo, re-issue, CSV), whispers, awards (+reveal), photos, yearbook, jukebox, announcements, projector control. RPCs curl-verified; **live camera scan untested** (browser pane blocks camera) — test on a real phone.
- [x] /projector: ambient, whispers wall, awards (live bars), cinematic reveal (spotlights converge on winner portrait), announcement, gallery, Final Waltz — driven by `event_state` over Realtime (+30 s polling fallback)

### Phase 4 — Extended
- [x] DB: photos, yearbook, songs, announcements, event_state + storage buckets/policies
- [ ] Atelier: gallery (Fragments of Forever), album, timeline, yearbook UI (`/atelier?view=gallery|yearbook`) — scene + overlay are placeholders
- [ ] Jukebox: gramophone salon scene + queue/request/vote panel — placeholders
- [x] Final Waltz cinematic on /projector (dim → photographs → golden whispers → closing words; organizer-provided music after one click)

### Phase 5 — QA
- [x] Local Supabase running; RLS/RPC smoke tests (see commit history / this file)
- [x] Desktop 1440×900 + phone 375×812 screenshots: street, whispers, ballroom, guest list, pass
- [x] 1080p projector test (whispers wall, Final Waltz)
- [x] Production build size check + Lighthouse pass (26 Nov: a11y/SEO/best-practices 100; boot trace clean — 2 long tasks, ~23 ms blocking; two per-frame wastes removed: CameraRig now allocation-free, LightBudget scene sweep runs every 6th frame not every frame). Real-phone camera check-in still to test.

## Known limitations (honest)
- Photo/voice uploads happen before the RPC call; a failed RPC can leave an orphaned file in a private bucket (never public).
- IP-based rate limiting depends on proxy headers (`cf-connecting-ip` / `x-forwarded-for`); behind an unusual proxy it falls back to a shared bucket.
- Reactions are rate-limited but not strictly one-per-person (anonymous by design).
- Fonts load from Google Fonts; first paint of 3D text textures waits for them.
