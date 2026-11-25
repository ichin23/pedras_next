# Pitfalls Research

**Domain:** Physical-to-digital stone origin traceability (*Pedras de São Thomé*), anti-counterfeiting, Next.js + Supabase RLS multi-tenant chains, and mobile camera OCR on 1 cm ink-stamped rough quartzite
**Researched:** 2026-11-25
**Confidence:** HIGH (database, RLS, Next.js auth, Damm math, browser/camera APIs) / MEDIUM-LOW (real-world OCR read rate on dusty 1 cm quartzite — empirically unverified pending physical stone photo tests)

---

## Critical Pitfalls

### Pitfall 1: Public Lookup Exposing the `certificates` Table via PostgREST (`anon` ID Scraping)

**What goes wrong:**
To let a `Consumidor final` verify a stone without logging in, developers add an `anon` `SELECT` RLS policy on `certificates` and `chain_events`. Because Supabase exposes PostgREST directly at `/rest/v1/` with an OpenAPI schema using the public `NEXT_PUBLIC_SUPABASE_ANON_KEY`, any attacker can call `GET /rest/v1/certificates?status=eq.active&is_claimed=eq.false` and dump **every valid, unclaimed certificate ID in the country**, then ink-stamp counterfeit look-alike stone with genuine unclaimed IDs.

**Why it happens:**
Developers confuse "publicly verifiable by exact ID" with "publicly queryable table." Supabase grants default privileges on `public` schema tables and exposes no built-in rate limiting on PostgREST table or RPC endpoints. Sequential or predictable numeric IDs (`202600001` + Damm check digit) make the problem fatal because the Damm algorithm is public math—an attacker can enumerate valid check-digit IDs offline and probe them in bulk.

**How to avoid:**
1. **Revoke direct `anon` table access completely:** `REVOKE ALL ON certificates, chain_events, companies FROM anon;` — never grant `anon` `SELECT` on chain tables.
2. **Expose verification strictly through a narrow `SECURITY DEFINER` RPC or Next.js Route Handler** (`lookup_certificate_by_code(p_code TEXT)`):
   - Require exact full-code match (minimum 10–12 non-sequential digits generated from a CSPRNG/HMAC-derived random space + Damm digit, not predictable sequences).
   - Never support `ILIKE`, prefix search, pagination, or bulk arrays in the public lookup.
   - Return only sanitized public provenance fields (quarry name/city, current chain stage, timestamp, claim state)—never expose internal company user emails, CNPJ contact details, commercial volumes, or buyer PII.
3. **Add edge/server rate limiting:** Route public lookups through a Next.js Route Handler or Supabase Edge Function backed by IP + fingerprint throttling (e.g., Upstash Redis sliding window) before hitting PostgreSQL, since PostgREST itself has no built-in data-API rate limits.

**Warning signs:**
- Browser Network tab on the public lookup page shows direct requests to `supabase.co/rest/v1/certificates?...` with `apikey: eyJ...` instead of a rate-limited `/api/verify` or tightly scoped RPC.
- Certificate IDs follow `YYYY00001X` sequential patterns where changing one middle digit and recomputing Damm yields another company's valid stone.

**Phase to address:**
Core Database Schema, Auth & RLS Foundation + Public Verification API Phase.

---

### Pitfall 2: Split Race Conditions & Mass-Balance Unit/Yield Loopholes at `Beneficiamento`

**What goes wrong:**
A dishonest processor (`Beneficiamento`) exploits either concurrency bugs or stone unit-conversion ambiguity to launder counterfeit stone under one genuine quarry block:
1. **Concurrency double-split (TOCTOU):** Two simultaneous requests (double-tap on laggy Wi-Fi or parallel script calls) read `remaining_quantity = 100`, pass an application-level `if (requested <= remaining)` check, and split `80` twice (`160` total) out of a `100`-unit block.
2. **Unit/yield inflation:** `Mineradora` registers raw irregular quarry blocks (*plaqueados / lajes brutas*) in **tonnes**, while `Beneficiamento` cuts them into thin 1–3 cm **m²** slabs (`serrada` / `filete`). Without thickness-bounded conversion factors and cutting-loss accounting (CETEM studies note ~40% useful recovery in São Thomé extraction and significant sawing/aparas waste; standard calibrated flooring averages ~54–55 kg/m², or ~18–19 m²/tonne), a processor claims 1 tonne yielded 60 m² instead of 18 m² and stamps 42 m² of uncertified rock.
3. **Ghost-remainder aggregation ("salami slicing") & post-split voiding:** Accumulating 0.5–2 m² leftover kerf/offcut balances across 50 historical parent blocks to mint a clean 50 m² child certificate of counterfeit stone, or splitting a parent block while it is still `IN_TRANSIT` before confirming receipt.

**Why it happens:**
PostgreSQL defaults to `READ COMMITTED` isolation—separate `SELECT` (in Next.js) followed by `UPDATE`/`INSERT` are non-atomic. Furthermore, naive software mass-balance assumes 1:1 weight-to-weight or area-to-area conservation rather than physical stone geometry (raw mass -> saw kerf/waste -> finished area by thickness class).

**How to avoid:**
1. **Enforce splitting exclusively inside an atomic PostgreSQL RPC (`split_parent_certificate`)**:
   - Lock the parent row first with `SELECT ... FROM certificates WHERE id = p_parent_id FOR UPDATE` (if locking multiple rows, sort UUIDs deterministically to prevent deadlocks).
   - Verify inside the transaction that: caller belongs to the *active* current-custody `Beneficiamento` company, parent `custody_status = 'CONFIRMED_IN_CUSTODY'` (never `IN_TRANSIT` or `CLAIMED`), and `parent.remaining_mass_kg >= allocated_input_kg` (or atomic `UPDATE ... SET remaining = remaining - p_amount WHERE id = ... AND remaining >= p_amount`).
   - Add table `CHECK (remaining_quantity >= 0)` and a constraint trigger verifying `SUM(child.allocated_parent_quantity) <= parent.initial_quantity` across all non-voided children.
2. **Require homogeneous mass-balance accounting (`allocated_parent_kg` + yield bounds):**
   - Every child certificate at `Beneficiamento` must declare **both** `output_area_m2` + `nominal_thickness_mm` (for commerce) **and** `consumed_parent_kg` (deducted from the parent block's kg balance), bounded by a configurable quartzite density/yield sanity envelope (~2,600–2,700 kg/m³ -> e.g. 10 mm slab ≈ 26–27 kg/m² minimum mass floor; any split implying < physical quartzite density minus tolerance is rejected or flagged for Certifying Authority audit).
   - Automatically mark parent remainder as `EXHAUSTED_WASTE` when below minimum marketable threshold or after block closeout so tiny scraps cannot sit open forever; forbid pooling multiple parents into one unsegregated child without explicit multi-parent link accounting.

**Warning signs:**
- Split validation logic lives in Next.js Server Actions using two separate `supabase.from('certificates').select()` and `.insert()/.update()` calls.
- Parent blocks allow arbitrary `m²` child totals without recording thickness or consumed weight/volume.
- Children can be marked `CANCELLED`/`VOID` after already having downstream transfer events.

**Phase to address:**
Chain Custody State Machine & Beneficiamento Splitting Phase.

---

### Pitfall 3: Consumer Claim Spoofing, Preemptive Locking, & Naive "Valid = Authentic" UX

**What goes wrong:**
Because the public lookup page requires no login, allowing any anonymous visitor who knows/guesses a certificate ID to click "Claim/Lock as `Consumidor final`" creates two opposite exploits:
- **Preemptive griefing / DoS:** A malicious competitor or counterfeiter probes/scrapes active child IDs (or scans stones displayed in a `Loja` showroom) and locks them before the legitimate buyer takes delivery, ruining authentic stock for the honest seller.
- **Post-delivery cloning race:** A dishonest reseller stamps 10 pallets of fake stone with one real `Loja`-stage certificate ID. The first buyer verifies it and sees "Authentic, 0 claims" and forgets to click Claim—or the counterfeiter themselves locks it immediately on sale and tells the next 9 buyers "the system always says claimed after we sell it, don't worry."

**Why it happens:**
Treating `Consumidor final` claiming as an unauthenticated single-click toggle on a public URL treats possession of a visible physical code as proof of purchase/delivery—when in reality the ink-stamped number is visible to showroom visitors, truck drivers, installers, and anyone looking at a photo online.

**How to avoid:**
1. **Separate public read-only inspection from Seller-Initiated Delivery Handoff / Claim Token:**
   - The ink-stamped ID on the stone edge (`public_code`) allows **read-only provenance verification** only (showing quarry origin, custody path, and whether delivery to `Consumidor final` has already occurred, plus lookup velocity/distinct-region anomaly warnings).
   - **Locking/Claiming requires a two-factor delivery closure** rather than an open public button:
     - Option A (Recommended low-friction): The final `Loja` / `Distribuidora` (or `Beneficiamento` in direct sale) initiates "Entrega ao Consumidor Final" in the authenticated app, generating a **single-use buyer confirmation code / QR receipt link / WhatsApp-delivered OTP** handed to the actual purchaser upon delivery. Only a holder of *both* the physical stone's Damm-checked ID and the delivery confirmation secret (or invoice/phone-matched OTP) can finalize the `CLAIMED` lock.
     - Option B (If purely physical-code claim is required): Require buyer phone/CPF/WhatsApp OTP verification + timestamp/geolocation/photo of installed stone + allow `Loja` dispute window, while surfacing **distinct scan telemetry** ("Consultado 47 vezes em 6 cidades diferentes nos últimos 14 dias" — cloned code warning!) *even before* a claim occurs.
2. **Never display a binary green "Autêntico" badge without custody context:** Show explicit stage status (`Em trânsito`, `Em estoque na Loja X`, `Entregue ao Consumidor Final em DD/MM/AAAA`) and an alert banner if the code is still marked at `Mineradora` / `Beneficiamento` while a customer is holding cut stone in a retail yard.

**Warning signs:**
- A `POST /api/claim` route accepts only `{ certificateId }` without a seller-issued delivery token, OTP, or proof-of-delivery gate.
- Public verification UI displays only green/red "Válido / Inválido" without showing current custody stage or repeated-lookup warning counts.

**Phase to address:**
Custody Handoff Protocol & Consumer Verification/Claim Phase.

---

### Pitfall 4: Supabase Auth Privilege Escalation, Stale JWTs on Suspension, & Next.js Middleware Bypass

**What goes wrong:**
1. **Role spoofing via `user_metadata`:** Storing `role: 'admin'` or `company_id` in Supabase `user_metadata` lets any authenticated user promote themselves via browser console using `supabase.auth.updateUser({ data: { role: 'admin' } })`.
2. **Suspended companies keep operating for up to 1 hour:** Central Admin suspends a fraudulent `Mineradora` or `Beneficiamento`, but Supabase JWTs are stateless and remain cryptographically valid until expiration (default 3600 s). If RLS only checks `auth.jwt() -> 'app_metadata'`, the suspended company can mint/split/transfer dozens of fake certificates before its token expires.
3. **Auth bypass via `getSession()` or Middleware-only security:** Using `supabase.auth.getSession()` in Next.js Server Components/Actions reads unverified cookies; relying on Next.js `middleware.ts` alone exposes routes/Server Actions to header-spoofing middleware bypasses (as demonstrated by `CVE-2025-29927` on self-hosted Next.js prior to `14.2.25`/`15.2.3`) and leaves direct PostgREST calls unprotected.
4. **Exposed `SECURITY DEFINER` RPCs and Postgres Views:** Creating helper views without `WITH (security_invoker = true)` (which execute as the `postgres` owner and bypass RLS) or `SECURITY DEFINER` RPCs in `public` without `REVOKE EXECUTE FROM public, anon` and `SET search_path = ''`.

**Why it happens:**
Tutorials routinely mix `user_metadata` and `app_metadata`, call `getSession()` on the server, treat Next.js middleware as a firewall, and forget that PostgreSQL grants `EXECUTE` on new `public` functions to `PUBLIC` by default.

**How to avoid:**
1. **Database-backed role & active status checks in RLS/RPCs:** Store company membership and role (`admin`, `mineradora`, `beneficiamento`, `importadora`, `distribuidora`, `loja`) in relational tables (`company_members`, `companies`) with `companies.status IN ('pending', 'active', 'suspended', 'revoked')`. Every RLS policy and RPC must join/check `companies.status = 'active'` and `company_members.is_active = true` live—never trust JWT claims alone for suspension enforcement. (Also use `app_metadata` *only* as a secondary read hint, updated exclusively via Service Role).
2. **Next.js Server Auth Defense-in-Depth:**
   - Never call `supabase.auth.getSession()` on the server.
   - Use `supabase.auth.getClaims()` for fast SSR layout/read checks (verifies JWT signature locally against JWKS), and **always call `supabase.auth.getUser()`** inside every Server Action / Route Handler performing state mutations or admin actions to verify live revocation with Supabase Auth.
   - Treat `middleware.ts` strictly as optimistic UX redirection; duplicate auth/authorization in a Data Access Layer (DAL) + Server Actions + PostgreSQL RLS. Keep Next.js patched (`>=15.2.3` / latest LTS).
3. **Harden SQL surface:**
   - Enable RLS on every `public` table (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY`).
   - Use `ALTER VIEW ... SET (security_invoker = true)` on any view in `public`.
   - For all `SECURITY DEFINER` functions: `SET search_path = ''`, fully qualify table names (`public.certificates`), `REVOKE ALL ON FUNCTION ... FROM PUBLIC, anon`, and `GRANT EXECUTE` strictly to `authenticated` (or keep internal helpers in a private non-exposed `internal` schema).

**Warning signs:**
- SQL policies containing `auth.jwt() -> 'user_metadata'`.
- Server Actions or API routes calling `supabase.auth.getSession()`.
- Creating `CREATE VIEW` in migrations without `WITH (security_invoker = true)`.
- Running `supabase db lint` / Supabase Security Advisor flags `security_definer_view`, `function_search_path_mutable`, or `rls_disabled_in_public`.

**Phase to address:**
Phase 1: Core Database Schema, Auth & RLS Architecture (enforced with automated `pgTAP`/SQL RLS negative-test suite from day one).

---

### Pitfall 5: Recursive Lineage CTEs Colliding with RLS & Causing Query Timeouts

**What goes wrong:**
To render parent-to-child stone genealogy (or walk upward from a `Loja` child slab back to the original `Mineradora` block), a query uses `WITH RECURSIVE`. When run directly under RLS on a self-referencing `certificates (id, parent_id)` table:
1. PostgreSQL injects RLS policies into *every recursive iteration*, blocking planner pushdown, causing severe latency spikes, or throwing `infinite recursion detected in policy for relation "certificates"` if any RLS policy itself queries `certificates` or circularly references `chain_events`.
2. Missing indexes on `parent_id` and un-wrapped `auth.uid()` calls force sequential scans at every tree level.
3. Any corrupted cycle (`parent_id = id` or A -> B -> A) or deep accidental chain hangs the database connection pool during public lookups.

**Why it happens:**
PostgreSQL's query planner treats un-wrapped `auth.uid()` inside RLS expressions as potentially row-volatile (evaluating JWT parsing per scanned row), and cannot optimize recursive CTE joins across security barriers.

**How to avoid:**
1. **Store a materialized `root_certificate_id` alongside `parent_certificate_id`:**
   - Since every child originates from one `Mineradora` root block (even if split again later), storing `root_id UUID NOT NULL` (pointing to the `Mineradora` block, enforced by `BEFORE INSERT` trigger) lets the public verification page fetch origin quarry + full root summary in a **single indexed O(1) join** without needing a deep recursive CTE on every consumer scan!
2. **When `WITH RECURSIVE` is needed (full lineage tree), isolate and bound it:**
   - Execute traversal inside a `SECURITY DEFINER` function (`SET search_path = ''`) that first checks authorization once, then runs the recursive CTE internally without per-row RLS re-injection.
   - Add `CYCLE id SET is_cycle USING path` (PostgreSQL 14+), explicit `WHERE depth < 10`, `CHECK (parent_id <> id)`, and `SET LOCAL statement_timeout = '2s'`.
3. **Standard RLS hygiene on all chain tables:**
   - Wrap auth calls as `(select auth.uid())` so Postgres evaluates them once as an `InitPlan`.
   - Create B-tree indexes on every column used in RLS predicates (`company_id`, `parent_id`, `root_id`, `sender_company_id`, `receiver_company_id`).

**Warning signs:**
- `EXPLAIN ANALYZE` under `SET ROLE authenticated` shows `SubPlan` / `Seq Scan` repeated across CTE loops or `Function Scan` calling `auth.uid()` thousands of times.
- Schema lacks `root_id` or `CHECK (id <> parent_id)`.

**Phase to address:**
Core Database Schema & Lineage Model Phase (before populating test trees or building the public lookup).

---

### Pitfall 6: Mobile Camera, Autofocus Macro Blur, & In-App Browser Failures on 1 cm Quartzite Edges

**What goes wrong:**
Field testing on real Brazilian mobile devices collapses before OCR even runs:
1. **Minimum focus distance mismatch:** A standard smartphone wide lens cannot focus closer than ~8–15 cm. When users hold the phone 4–5 cm away to make a tiny **1 cm** stamp fill the viewfinder, the image is completely blurry. Conversely, iPhone 13 Pro+ auto-switches between Wide and Ultra-Wide macro lenses mid-aim, causing jarring focus jumps in WebRTC/browser `<video>` streams.
2. **iOS Safari WebKit locks & memory crashes:** Programmatic `focusDistance` / `focusMode` `MediaTrackConstraints` are ignored on iOS Safari; missing `playsinline muted autoplay` forces fullscreen video; unpurged offscreen `<canvas>` buffers trigger `Total canvas memory use exceeds the maximum limit` and render blank white frames; `createImageBitmap` + manual EXIF rotation libraries cause 90°/180° double-rotation.
3. **WhatsApp / Instagram In-App Browser Trap:** In Brazil, buyers and `Loja` staff routinely open verification URLs shared via WhatsApp. WhatsApp's `WKWebView` / Android WebView frequently breaks or blocks `navigator.mediaDevices.getUserMedia`.
4. **Next.js / Vercel `413 Payload Too Large`:** Uploading a raw 12–48 MP phone photo (5–12 MB) through a Next.js Server Action (1 MB default limit) or Vercel Route Handler (4.5 MB hard platform ceiling) fails with HTTP `413` before the code even runs.

**Why it happens:**
Desktop webcam testing never hits iOS WebKit focus constraints, mobile RAM ceilings, EXIF tags, WhatsApp WebView restrictions, or 48 MP HEIC/JPEG file sizes.

**How to avoid:**
1. **Design guided optical framing for 15–20 cm + digital crop (not 4 cm macro):**
   - Draw a horizontal **1:6 aspect-ratio aiming reticle** (`Guia de enquadramento`) on screen calibrated for ~15–20 cm shooting distance (inside every phone's native sharp focus plane), instructing *"Afaste ~15 cm e alinhe o carimbo na faixa"* rather than *"chegue bem perto"*, and capture at high sensor resolution (`ideal: { width: 1920, height: 1080 }`) before cropping strictly to the reticle ROI.
2. **Mandatory camera + upload fallback stack:**
   - Always include `playsinline muted autoplay` on `<video>`.
   - Wrap `getUserMedia` in a `try/catch` that seamlessly falls back to `<input type="file" accept="image/*" capture="environment">` (works reliably inside WhatsApp WebView and low-RAM phones!), plus a visible prompt to open in Safari/Chrome if live viewfinder is blocked.
3. **Safe client-side ROI crop & memory cleanup:**
   - Do **not** mix manual EXIF rotation scripts with modern browsers (which default to `image-orientation: from-image`); normalize pixel buffers explicitly via `createImageBitmap(blob, { imageOrientation: 'from-image', resizeWidth: 1600 })` (or `'none'` only if coordinates are raw-buffer aligned), crop solely the stamp band (< 300 KB JPEG/PNG), call `imageBitmap.close()`, and reset temporary canvases (`canvas.width = 1; canvas.height = 1`) immediately.
   - Never stream full phone photos through Next.js Server Actions: either crop/compress client-side to < 500 KB before calling an OCR Route Handler, or upload full evidence photos directly from browser to Supabase Storage via signed upload URLs.

**Warning signs:**
- OCR tests only run on crisp desktop screenshots or cropped samples instead of live mid-range Android + iPhone captures inside WhatsApp WebView.
- `<video>` element lacks `playsInline`, or `ServerAction` receives raw `File` objects directly from `<input type="file">`.

**Phase to address:**
Physical Marking & Mobile OCR Feasibility Spike (early validation phase!) + Public Verification & Field Capture Phase.

---

### Pitfall 7: Raw OCR Failure on Textured Stone + Dangerous Damm "Auto-Correct"

**What goes wrong:**
1. **Unprocessed Tesseract.js chokes on quartz texture & rural 3G:** Tesseract's LSTM expects clean black-on-white flat text and uses global Otsu thresholding internally. On split-face *Pedra de São Thomé* (sparkling quartz crystals, mineral veins, sunlight shadow across the 1 cm edge, smeared ink), Otsu turns stone grain into dense black noise, causing 0%–20% read accuracy; meanwhile loading Tesseract.js WASM + `eng.traineddata` (~2–4 MB+) stalls on weak quarry 3G.
2. **Uncropped Cloud Vision reads the wrong stone or breaks billing:** Pointing Cloud Vision `TEXT_DETECTION` at a stacked pallet of slabs reads digits from **3 adjacent stones** or mixes neighboring codes into one string; calling Cloud Vision on live video frames instead of a single shutter-captured ROI crop explodes GCP bills and opens an unauthenticated financial DoS vector.
3. **Damm over-confidence & silent wrong-stone auto-correction:** Developers assume Damm catches all OCR mistakes. In fact, Damm guarantees 100% detection of **single-digit** and **adjacent-transposition** errors—it has a ~10% blind miss rate on **multi-digit OCR substitution bursts** (e.g., blurred ink misreading two digits simultaneously), cannot detect prepended/dropped leading zeros if length isn't fixed, and struggles with insertion/deletion shifts. Worse: if software automatically "repairs" a failed Damm read by testing all 1-digit perturbations and picking the first Damm-valid candidate without user confirmation, an OCR misread can silently match **another real certificate belonging to a different stone**.

**Why it happens:**
Treating physical stone stamping as standard document OCR, overlooking the fixed geometry of a 1 cm edge, and conflating check-digit math (error detection) with error correction.

**How to avoid:**
1. **Validate physically first (Spike Gate before committing to OCR stack):**
   - Print/stamp candidate numeric fonts (e.g., wide, open-aperture stencil/sans-serif like OCR-B or DIN 1451 with generous tracking, fixed exact digit length, using waterproof solvent pigment ink) onto real rough and sawn 1 cm *Pedra de São Thomé* edges; test under shade, direct sun, and wet dust with real phones before locking the OCR engine. *(Real-world accuracy on dusty 1 cm quartzite remains empirically unverified until this test runs.)*
2. **Constrained OCR pipeline + strict post-processing:**
   - **Fix exact digit length** (e.g., always 10 or 12 digits—eliminates Damm's leading-zero vulnerability and rejects fragmented/merged bounding boxes immediately).
   - **ROI strip isolation:** Crop tightly to the horizontal aiming box before OCR so adjacent stacked stones are excluded.
   - **For Tesseract.js (offline/fallback):** Apply client-side grayscale + local adaptive thresholding (Sauvola/Bradley) or contrast stretch, enforce `tessedit_pageseg_mode: '7'` (single text line) and `tessedit_char_whitelist: '0123456789'`, lazy-load & cache in IndexedDB.
   - **For Cloud Vision (`TEXT_DETECTION` via authenticated/rate-limited backend):** Never trigger per-frame; fire only on explicit capture/shutter tap with normalized EXIF pixels, enforce payload size cap, SHA-256 deduplication, and GCP budget cutoffs.
3. **Human-in-the-loop Damm UX (Never silent auto-correct):**
   - Show the cropped stamp photo directly above large numeric keypad digits pre-filled with the OCR output.
   - Highlight Damm check failure in real time as the user fixes blurry digits against the zoomed stone-edge photo. If offering single-digit suggestions, display them strictly as selectable chips ("Você quis dizer `...`?") alongside the photo—never silently redirect to a guessed valid ID.

**Warning signs:**
- OCR architecture chosen without testing photos of real ink-stamped *Pedra de São Thomé* edges.
- Auto-correction code silently mutates an invalid Damm string into a valid one without showing the user the cropped stamp image.
- `Tesseract.js` called with default `PSM 3` and full ASCII character set, or `Cloud Vision` invoked from a `useEffect` loop on `<video>` frames.

**Phase to address:**
Phase 0/Early Spike (Physical Stamp & OCR Validation with Real Stone Photos) before building final Consumer Lookup & Field Capture UX.

---

### Pitfall 8: Quarry Connectivity Blackouts, Stamp Washout, & Two-Party Handoff Deadlocks

**What goes wrong:**
Field adoption collapses at quarries (`Mineradora`) and sawmills (`Beneficiamento`), causing workers to circumvent the system:
1. **Offline auth & double-tap chaos:** In rural São Thomé das Letras mining pits with patchy 3G, Supabase's `autoRefreshToken` fails offline; Next.js middleware calling `getUser()` crashes cached PWA route transitions; workers double-tapping "Gerar Lote" on slow connections spawn duplicate parent certificates; offline `signOut()` hangs trying to reach the server.
2. **Stuck two-party handoffs:** `Mineradora` initiates transfer to `Beneficiamento B`, who forgets to confirm receipt for 5 days, enters the wrong destination company, or gets suspended by Central Admin mid-transit. Because the block is locked in `IN_TRANSIT`, `Beneficiamento` cannot cut it and `Mineradora` cannot recall or reassign it—halting real trucks at the gate and prompting workers to ship stone unregistered.
3. **Physical ink destroyed during wet cutting:** Water-cooled diamond saws and acid/pressure washing at `Beneficiamento` erase standard water-based stamp ink from the parent block *before* splitting is recorded in the app.
4. **Glove & sunlight friction causing batch-mismatch fraud/errors:** Generating 30 child IDs in bulk while wearing dusty work gloves and stamping stones later leads to transposed IDs across pallets, or workers stamping one valid ID onto multiple un-logged slabs to save typing time.

**Why it happens:**
Building office-grade online web forms and strict synchronous state machines without modeling quarry connectivity, physical stone wet-processing, and exception paths in real truck-loading workflows.

**How to avoid:**
1. **Resilient mobile-first field UX & idempotency:**
   - Wrap middleware `getUser()`/`getClaims()` cleanly so network timeouts don't crash cached shells; use `signOut({ scope: 'local' })` fallback offline.
   - Attach client-generated UUID `idempotency_key` (with PostgreSQL `UNIQUE` constraint) to every `create_parent_block`, `split_block`, and `initiate_transfer` RPC so retries on flaky 3G never duplicate certificates.
   - Optimize UI for quarry ergonomics: high-contrast daylight palette (not low-contrast grays), oversized 48px+ touch targets for gloved hands, `inputMode="numeric"` large-digit verification, and batch stamp-sheet printing / pre-assigned sequential block stickers/stencils paired with quick camera confirmation.
2. **Explicit handoff exception states (Escape hatches without tampering):**
   - Model custody state explicitly: `IN_CUSTODY` -> `TRANSFER_PENDING` -> (`CONFIRMED` | `CANCELLED_BY_SENDER` | `REJECTED_BY_RECEIVER` | `DISPUTED_ADMIN`).
   - Sender may **cancel** a `TRANSFER_PENDING` handoff *before* receiver confirmation (appending an immutable `transfer_cancelled` audit event) if the truck was misrouted; Receiver may **reject with reason** (quantity discrepancy / damaged stamp), returning digital custody to Sender cleanly without enabling silent edits.
   - On company suspension by Central Admin, trigger an automatic flag on all open `TRANSFER_PENDING` shipments involving that company for Admin resolution.
3. **Physical-process safeguard at `Beneficiamento` gate:**
   - Require `Beneficiamento` to **verify/photograph the intact parent block stamp at receipt confirmation** *before* the block enters the wet diamond saw, binding the arrival photo to the `Mineradora → Beneficiamento` event so wet-saw erasure cannot sever parent lineage later.

**Warning signs:**
- State machine only has `send` and `confirm` with no `cancel_pending` or `reject_with_reason` transitions.
- Forms disable submit buttons only in React state without DB `idempotency_key` uniqueness.
- No requirement for solvent/waterproof industrial ink spec or pre-saw receipt photo.

**Phase to address:**
Chain Custody State Machine Phase + Quarry/Beneficiamento Field UX & Offline Resilience Phase.

---

## Technical Debt Patterns

Shortcuts that seem reasonable during MVP buildout but create expensive rewrites or security failures later.

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Using sequential auto-increment numeric IDs (`10001` + Damm) | Easy to read, short stamps, trivial DB sequence | Attackers enumerate valid unclaimed codes via Damm math & public lookup probing | **Never** — always derive IDs from random/HMAC space (`>=10` digits total) |
| Skipping unit normalization (letting `Mineradora` use `tonnes` and `Beneficiamento` enter unconstrained `m²`) | Avoids thickness/density UI fields in v1 | Completely breaks mass-balance anti-cloning; processors can mint unlimited m² from one block | **Never** — require thickness class + consumed kg/area bounds from first split schema |
| Calling Supabase directly from browser components with permissive `anon` `SELECT` policies | Faster prototyping without writing API/RPC layer | Exposes entire chain inventory & commercial relationships via PostgREST OpenAPI scraping | **Never** — lock `anon` tables immediately; expose public lookup via narrow RPC/Route Handler |
| Storing `role` or `company_id` in `user_metadata` | Avoids extra DB join in auth middleware | Critical privilege escalation (`supabase.auth.updateUser`) | **Never** |
| Hardcoding `Tesseract.js` directly without testing real stone photos | Ships OCR demo fast on desktop screenshots | Likely unacceptably high failure rate on dusty 1 cm quartzite; wastes time polishing broken UX | **Only** in an isolated Phase 0/1 spike gated by real stone photo benchmarks |
| Omitting `idempotency_key` on quarry mutation RPCs | Saves 1 column + 1 unique constraint | Duplicate parent lots & split race glitches over flaky rural 3G | **Never** — cheap to add on day one, painful to clean up in immutable ledgers |
| Mocking offline sync with naive `localStorage` queue | Quick "works offline" demo | Fails on Safari quota, drops auth tokens, replays stale conflict mutations | **Only** if limited strictly to read-only form draft recovery + idempotent online retry (defer full multi-actor offline sync to v2) |

---

## Integration Gotchas

Common mistakes when connecting Next.js, Supabase, mobile cameras, and OCR services.

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| **Supabase Auth + Next.js SSR** | Calling `supabase.auth.getSession()` in Server Components/Actions or relying only on `middleware.ts` | Use `getClaims()` for fast SSR reads and **`getUser()`** before every sensitive Server Action/API mutation; enforce DAL + RLS independently of middleware (`CVE-2025-29927` defense). |
| **Supabase Auth + Singleton Client** | Instantiating new `createBrowserClient()` per component/render or background sync worker | Keep one browser singleton with `navigator.locks` so concurrent tab/PWA token refreshes do not trigger `Invalid Refresh Token: Already Used` global logouts. |
| **Supabase PostgREST RPCs** | Leaving `SECURITY DEFINER` RPCs in `public` with default `PUBLIC` execute grants & mutable `search_path` | Always add `SET search_path = ''`, schema-qualify tables (`public.x`), `REVOKE EXECUTE ... FROM PUBLIC, anon`, and `GRANT EXECUTE` explicitly per role. |
| **Supabase Storage (`storage.objects`)** | Putting block/stamp evidence photos in a Public bucket assuming UUID filenames are secret, or forgetting `.list()` RLS | Store operational/audit photos in a **private bucket** with `storage.objects` `SELECT`/`INSERT` RLS using `storage.foldername(name)` and short-lived server-generated signed URLs. |
| **Google Cloud Vision API** | Calling `DOCUMENT_TEXT_DETECTION` on raw uncropped mobile photos (or exposing API key in `NEXT_PUBLIC_*`), ignoring EXIF orientation | Call `TEXT_DETECTION` strictly server-side from a rate-limited Route Handler/Edge Function on tightly cropped, EXIF-normalized ROI strips (< 500 KB), with SHA-256 request deduplication and GCP billing caps. |
| **iOS Safari `<video>` / Camera** | Omitting `playsInline` or attempting `track.applyConstraints({ advanced: [{ focusDistance }] })` | Include `playsInline muted autoplay`, never rely on WebKit focus-distance APIs (unsupported on iOS), guide physical distance (~15–20 cm), and keep `<input type="file" accept="image/*" capture="environment">` fallback for WhatsApp/in-app WebViews. |
| **Vercel / Next.js File Uploads** | Posting raw 8 MB iPhone photos to a Server Action (1 MB limit) or Route Handler (4.5 MB Vercel ceiling) | Crop & resize to the stamp ROI on `<canvas>`/`createImageBitmap` (< 500 KB) before OCR upload, or use client-direct signed uploads to Supabase Storage for full evidence photos. |

---

## Performance Traps

Patterns that work during development with 20 test rows and fast Wi-Fi, then break in production.

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| **Unwrapped `auth.uid()` in RLS policies** | Dashboard & custody list queries climb from 5 ms to 500+ ms under load | Wrap every call as `(select auth.uid())` and `(select auth.jwt())` + B-tree index all policy filter columns | ~5,000–10,000+ certificate/event rows |
| **RLS evaluated inside `WITH RECURSIVE` lineage queries** | Public lookup or split-history tree queries time out or hit `infinite recursion detected in policy` | Store materialized `root_id` for O(1) public origin lookup; encapsulate multi-hop recursive CTEs inside a `SECURITY DEFINER` function with `CYCLE`, `depth < 10`, and `statement_timeout` | Tree depth >= 3–4 splits across >10,000 rows |
| **iOS Safari canvas memory hoarding** | Second or third consecutive stone scan renders blank white preview or crashes Safari tab (`Total canvas memory use exceeds...`) | Downscale via `createImageBitmap(..., { resizeWidth })`, call `imageBitmap.close()`, and reset `canvas.width = 1; canvas.height = 1` immediately after cropping | 2–4 scans on iOS Safari with 12–48 MP camera inputs |
| **Continuous frame-by-frame WASM OCR on `<video>`** | Mid-range Android phones overheat in quarry sun, UI freezes, battery drains rapidly | Use lightweight frame-stability / click-to-capture shutter (or throttled 1–2 fps crop only when sharp), running OCR in a dedicated Web Worker on a cropped strip | Immediate on mid-range Android devices in outdoor heat |
| **Eager-loading Tesseract.js + `.traineddata` in main bundle** | Public verification page stalls for 10–25 s over 3G before showing manual input box | Render manual Damm-checked numeric entry immediately (`< 50 KB` JS); lazy-load OCR worker only when user opens camera scan and cache `.traineddata` in IndexedDB | First-time mobile users on rural 3G |
| **Per-row `createSignedUrl()` calls in dashboard tables** | Admin/company certificate tables take 3–8 seconds to load and hit Supabase Storage rate limits | Fetch `createSignedUrls()` in bulk server-side only for visible paginated rows (10–20 items) | Pages displaying >25–50 evidence thumbnails |

---

## Security Mistakes

Domain-specific security issues beyond generic web hygiene.

| Mistake | Risk | Prevention |
|---------|------|------------|
| **Allowing `UPDATE`/`DELETE` on `chain_events` or `certificates.initial_quantity`** | Colluding company or compromised account rewrites history or inflates historical block capacity after splitting | Enforce append-only `chain_events` via PostgreSQL `REVOKE UPDATE, DELETE` + trigger blocking mutations; lock `initial_quantity` after creation via immutable-column trigger. |
| **Stage transition rules checked only in Next.js UI/API** | Attacker calls Supabase PostgREST directly to jump backward (`Loja -> Mineradora`) or skip mandatory `Mineradora -> Beneficiamento` | Enforce valid state transitions (`Mineradora -> Beneficiamento` mandatory first hop; forward-only stage ordering afterward) in PostgreSQL `BEFORE INSERT/UPDATE` triggers + custody RPCs. |
| **Using Damm auto-correction silently without re-verification** | OCR misread of 2 digits gets "fixed" to a completely different company's valid stone certificate | Restrict Damm validation to error detection + user-confirmed suggestion chips paired with zoomed stamp photo preview. |
| **Exposing full CNPJ/company/buyer PII on public verification** | Competitors harvest customer lists, supplier networks, and purchase volumes from public lookup | Return only public certification attributes (origin quarry name/municipality, status, anonymized/verified chain stages, claim date) on public verification. |
| **Trusting client-supplied timestamps or geolocation** | Backdating splits/transfers around suspension timestamps or spoofing quarry coordinates | Generate `created_at = now()` exclusively inside PostgreSQL defaults/triggers; treat GPS/EXIF metadata as unverified telemetry, not cryptographic proof. |
| **Leaving `storage.objects` listing open on public/private buckets** | Attacker runs `.list()` to scrape all uploaded block/invoice/stamp photos across companies | Enforce strict path-scoped `SELECT` RLS on `storage.objects` (`company_id` folder prefix) and avoid exposing bulk `.list()` to `anon` or cross-tenant users. |

---

## UX Pitfalls

Common user experience mistakes in quarry, sawmill, and construction-site traceability workflows.

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| **Assuming users scan from clean desktop/Chrome browsers** | End buyers opening verification links sent over WhatsApp hit broken camera permissions and abandon verification | Detect in-app WebView / `getUserMedia` failure cleanly, auto-present native `<input type="file" capture="environment">`, and show prominent manual numeric input + "Abrir no navegador" hint. |
| **Tiny, low-contrast inputs for manual code entry** | Quarry workers with gloves and buyers in bright midday sun mistype 10–12 digits and blame the system | High-contrast dark-on-light (sunlight-readable) UI, `inputMode="numeric"`, grouped digit display (`1234 5678 90-1`), instant Damm check-digit feedback, and minimum 48px touch targets. |
| **Requiring 1-by-1 full-form entry for 40 cut slabs** | `Beneficiamento` operators abandon real-time registration and batch-enter fake numbers days later | Support fast batch-child generation from a single parent block (shared thickness/finish template + sequential/array ID generation + quick stamp-sheet preview). |
| **Generic software terms instead of *Pedra São Thomé* trade terms** | Confusion at quarry/sawmill causing wrong unit entry (`tonelada` vs `m²`, *laje bruta* vs *serrada*) | Use native `pt-BR` stone-trade terminology (*Laje Bruta / Bloco*, *Serrada*, *Calibrada*, *Filete / Canjiquinha*, *Caco*, *m²*, *kg/ton*) with clear unit hints. |
| **Showing binary "Autêntico!" when a stone is still digitally at `Mineradora`** | Buyer unknowingly buys stone stamped with an un-transferred or cloned ID | Display a visual step-by-step chain timeline highlighting *where* the stone should physically be (`Mineradora -> Beneficiamento -> Loja`) and warn explicitly if digital custody doesn't match physical context. |

---

## "Looks Done But Isn't" Checklist

- [ ] **PostgREST direct attack test:** Calling `curl https://<project>.supabase.co/rest/v1/certificates -H "apikey: <anon>"` returns `401/403` (empty/blocked), NOT the certificates table.
- [ ] **Suspended company lockout test:** Suspending a `Mineradora` or `Beneficiamento` via Central Admin immediately rejects `split_block` and `create_certificate` calls **even using a pre-existing valid JWT** without waiting 1 hour for token expiry.
- [ ] **Concurrent split stress test:** Firing 10 parallel split requests of `60 kg` each against a `100 kg` parent block succeeds **at most once** and leaves `remaining >= 0` with exact sum parity.
- [ ] **Cross-tenant & stage-skipping SQL negative tests (`pgTAP`):** Directly invoking Supabase RPCs/inserts as `Loja` trying to mint a root block, or `Mineradora` trying to transfer directly to `Loja` (skipping `Beneficiamento`), or `Beneficiamento` splitting an `IN_TRANSIT` block all fail at the DB layer.
- [ ] **Real stone edge OCR test:** Tested against >=30 photos of actual **1 cm ink-stamped rough *Pedra de São Thomé* edges** (wet/dusty, shade/sunlight, split-face/sawn) across mid-range Android Chrome, iOS Safari, AND **inside WhatsApp in-app browser**, with < 500 KB upload payload verified.
- [ ] **Claim griefing & cloning simulation:** Scanning a stone in a `Loja` showroom cannot lock out the real buyer before `Loja` initiates delivery confirmation, and scanning the same code from multiple distinct browsers/sessions surfaces duplicate-scan anomaly telemetry.
- [ ] **Flaky-network idempotency test:** Tapping "Gerar / Dividir / Transferir" 3 times rapidly while toggling airplane mode produces **exactly 1** record/event in PostgreSQL.

---

## Recovery Strategies

When pitfalls occur in production despite prevention, how to contain and recover.

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| **Public table leak / ID scraping discovered** | MEDIUM | Revoke `anon` `SELECT` grants immediately; rotate/migrate to non-sequential CSPRNG-derived IDs for new issuances; audit scan spikes across existing unclaimed codes and force delivery-OTP verification on high-scan unclaimed lots. |
| **Mass-balance over-split found on a block** | MEDIUM | Freeze affected `Beneficiamento` company (`status = 'suspended'`), flag all child certificates descended from `root_id` as `UNDER_AUDIT` (visible on public lookup), reconcile physical NF-e/invoices offline via Central Admin, and deploy atomic `FOR UPDATE` RPC patch. |
| **Compromised/colluding `Mineradora` issuing fake origin certificates** | HIGH | Suspend company in DB (live RLS blocks new actions instantly); mark un-transferred/suspect `root_id` lineages as `REVOKED_CERTIFICATION` so public scans display explicit red warning; preserve immutable audit trail for legal/certifier review. |
| **OCR read rate collapses in real quarry/buyer field rollout** | LOW–MEDIUM | Because manual Damm-checked numeric entry + cropped photo preview works standalone, immediately switch default scanner UI to "Foto guiada + Confirmação manual rápida" while iterating font/ink/preprocessing or Cloud Vision ROI tuning without halting chain operations. |
| **Handoff deadlocked (`IN_TRANSIT` stuck between two companies)** | LOW | Run Central Admin override RPC (`admin_resolve_handoff`) appending an immutable `admin_intervention` audit event returning custody to sender or completing confirmed receipt with documented reason. |

---

## Pitfall-to-Phase Mapping

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| **P1: `anon` table scraping & sequential ID enumeration** | Phase 1 (DB/RLS Foundation) + Public Verification Phase | `curl` PostgREST with `anon` key blocked; IDs non-sequential CSPRNG + Damm; rate limiter tested with burst requests |
| **P2: Split race conditions & mass-balance unit/yield loopholes** | Phase 2 (Chain Custody & Beneficiamento Splitting Core) | Parallel concurrency test (`Promise.all` x10 splits) enforces cap; kg-based + thickness-bounded yield trigger rejects over-allocation |
| **P3: Consumer claim spoofing & preemptive locking** | Phase 3 (Downstream Handoffs & Consumer Claim/Lock) | Unauthenticated claim without seller-initiated delivery token/OTP fails; high-frequency multi-device scans trigger anomaly alert |
| **P4: Stale JWTs, `user_metadata` escalation, Next.js middleware bypass** | Phase 1 (Auth, Governance & RLS Foundation) | `pgTAP` / SQL tests verify suspended JWT rejected immediately, `user_metadata` ignored, Server Actions call `getUser()` independently of middleware |
| **P5: Recursive CTE RLS loops & performance degradation** | Phase 1 (Schema) + Phase 2 (Lineage Queries) | `root_id` indexed for O(1) lookup; `EXPLAIN ANALYZE` on `WITH RECURSIVE ... CYCLE` under `authenticated` role completes < 20 ms |
| **P6: Mobile camera macro blur, iOS WebKit & WhatsApp WebView crashes** | Early Physical/OCR Spike + Mobile Capture Phase | Tested on physical iOS Safari, Android Chrome, and WhatsApp WebView; `1x1` canvas purge prevents OOM across 10 consecutive scans; < 500 KB crop upload |
| **P7: Textured quartzite OCR failures & silent Damm auto-correct** | Early Physical/OCR Spike (before full Lookup UI) | Benchmarked on real 1 cm ink-stamped *Pedra de São Thomé* photos; manual zoomed-crop confirmation works with zero silent ID mutation |
| **P8: Quarry 3G dropouts, duplicate submits, & handoff deadlocks** | Phase 2 (State Machine) + Field Ergonomics Polish Phase | Idempotency keys block duplicate submits on network replay; `cancel_pending` / `reject` transitions tested; pre-saw arrival photo enforced |

---

## Sources

- **Supabase Official Documentation & Security Advisories:** Row-Level Security (`user_metadata` vs `app_metadata`, `(select auth.uid())` initPlan wrapper, `security_invoker` views, `SECURITY DEFINER` `SET search_path` & `REVOKE EXECUTE` from `public`/`anon`), `@supabase/ssr` (`getClaims()` vs `getUser()` vs `getSession()`), Storage RLS (`storage.objects`, public vs private buckets, `storage.foldername()`), PostgREST OpenAPI introspection & lack of default data-endpoint rate limits, stateless JWT TTL vs DB suspension checks (`supabase.com/docs`, `github.com/supabase`).
- **Next.js / Security Advisories:** `CVE-2025-29927` (NIST NVD / Next.js middleware `x-middleware-subrequest` bypass fixed in `12.3.5`, `13.5.9`, `14.2.25`, `15.2.3`) advocating Defense-in-Depth in Data Access Layers and Server Actions; Next.js Server Action 1 MB default limit and Vercel Serverless 4.5 MB payload limit (`vercel.com/docs`, `nvd.nist.gov`).
- **PostgreSQL Official Documentation:** `WITH RECURSIVE` `CYCLE` clause (PG 14+) and `statement_timeout` (`postgresql.org/docs`); `SELECT ... FOR UPDATE` deterministic lock ordering & atomic `UPDATE ... WHERE ... RETURNING` concurrency control.
- **Cryptography & OCR / Vision Documentation:** Damm (2004/2007) quasigroup check-digit error-detection envelope (100% single-digit & adjacent transposition; misses multi-digit burst substitutions, insertion/deletion length shifts, and leading-zero changes); Tesseract.js LSTM global Otsu thresholding vs adaptive preprocessing, `PSM 7`, `tessedit_char_whitelist`, and `.traineddata` download footprint (`tesseract-ocr.github.io`, `github.com/naptha/tesseract.js`); Google Cloud Vision `TEXT_DETECTION` vs `DOCUMENT_TEXT_DETECTION`, EXIF vs pixel orientation mismatch, and per-feature billing risks (`cloud.google.com/vision/docs`).
- **Mobile Browser & WebKit Specifications:** MDN & WHATWG (`playsinline`, `createImageBitmap` `imageOrientation`, `<input type="file" capture="environment">` fallback for restricted `WKWebView`/in-app browsers, iOS Safari lack of programmatic `focusDistance` and canvas memory buffer hoarding).
- **Pedra de São Thomé Domain Literature:** CETEM (*Centro de Tecnologia Mineral*) technical reports on São Thomé das Letras quartzite extraction recovery (~40%) and sawing/beneficiamento fines & scrap generation (`cetem.gov.br`); stone trade conversion standards (~54–55 kg/m² or ~18–19 m²/tonne for standard calibrated flooring slabs, 5–20% jobsite cutting/breakage margin).

---
*Pitfalls research for: Rastreamento Pedras de São Thomé (Next.js + Supabase + Anti-Cloning + 1 cm Stone-Edge OCR)*
*Researched: 2026-11-25*
