Hier is het ultieme, uitputtende meesterdossier voor dit project. Omdat deze chat zometeen gewist wordt, is hier werkelijk elk technisch detail, elke actieve beveiligingsbevinding (alle 13 uit de scanner) met exacte bestanden en regels, elke openstaande taak, alle omgevingsvariabelen, en de complete architectuur vastgelegd zodat de volgende sessie of ontwikkelaar zonder enig verlies direct kan overnemen.

---

DEEL 1: Alle 13 Actieve Beveiligingsbevindingen (Scanner-audit)

Uit de live scananalyse (`security--get_scan_results`) zijn er momenteel exact 13 actieve bevindingen: 2 CRITICAL (Error) en 11 WARNING.

---

1. `lov_finding_462bd4b5c8909baf` [CRITICAL / ERROR] — Boekingsdetails publiek in te zien
* Categorie: `abusable_endpoints`
* Bestand: `src/lib/booking.functions.ts` (`getBookingStatus`, regels 4–23) & `src/routes/boeking.bevestiging.tsx`
* Kwetsbaarheid: `getBookingStatus` accepteert elke alfanumerieke referentie vanaf 4 tekens. Aangezien referenties gegenereerd worden als korte hex-codes (bv. `A3F9B2`), kan een willekeurige bezoeker referenties raden of scannen en direct `client_name`, `client_email`, `event_date`, `guests_count` en `amount_cent` uitlezen zonder enige authenticatie of e-mailverificatie.
* Exacte oplossing:
  1. Nooit volledige PII publiek retourneren via alleen de 6-tekens referentie.
  2. Maskeer de persoonsgegevens: retourneer `naam: "J*** D***"` en `email: "j***@g***.com"`.
  3. Of vereis in `getBookingStatus` een verificatieparameter (bijv. de eerste 3 letters van het e-mailadres ter verificatie) óf een onraadbaar 32-byte `access_token` in de bevestigingslink naar de klant.

---

2. `lov_finding_fd674ea895d0e53b` [CRITICAL / ERROR] — Bestelling gemarkeerd als 'paid' vóór bankoverschrijving binnen is
* Categorie: `payments_billing`
* Bestand: `src/lib/stripe-webhook.server.ts` (regels 128–131) en `src/lib/order.functions.ts`
* Kwetsbaarheid:
  ```typescript
  if (session.payment_status === "paid" || session.status === "complete") {
    await handleCheckoutCompleted(session);
  }
  ```
  Bij betaalmethodes zoals bankoverschrijving (`customer_balance` / overschrijving) geeft Stripe bij het aanmaken of indienen `status: "complete"`, maar `payment_status: "unpaid"`. Door de `|| session.status === "complete"` voert de webhook `finalizePaidOrder` direct uit: de bestelling krijgt `payment_status = 'paid'`, er wordt een factuur-PDF gegenereerd en verzonden, en het boerderijpersoneel ziet de bestelling als betaald terwijl het geld nog niet op de rekening staat.
* Exacte oplossing:
  Strikte controle op betalingsstatus:
  ```typescript
  if (session.payment_status === "paid") {
    await handleCheckoutCompleted(session);
  }
  ```
  Bij `payment_status !== "paid"` mag de bestelling hoogstens naar `pending_transfer` gaan, nooit naar `paid`.

---

3. `lov_finding_0b4e064fcbe949b5` [WARNING] — Betaling starten voor geannuleerde webshopbestelling (Checkout Session)
* Categorie: `access_control`
* Bestand: `src/routes/api/checkout/create-session.ts` (regels 53–56)
* Kwetsbaarheid: De route controleert alleen `if (order.payment_status === "paid")`. Als medewerkers een bestelling hebben geannuleerd (`order.status === "canceled"` of `order.payment_status === "canceled"`), kan een klant met een oude link alsnog een actieve Stripe Embedded Checkout sessie starten en afrekenen.
* Exacte oplossing:
  ```typescript
  if (order.payment_status === "paid" || order.payment_status === "canceled" || order.status === "canceled") {
    return Response.json({ error: "order_not_payable" }, { status: 400 });
  }
  ```

---

4. `lov_finding_13b058a71c1eb90f` [WARNING] — Betaling starten voor geannuleerde bestelling (Payment Intent)
* Categorie: `access_control`
* Bestand: `src/routes/api/stripe/create-payment-intent.ts` (regels 52–57)
* Kwetsbaarheid: Zelfde lek bij de PaymentIntent route: `order.payment_status === "paid" || order.payment_status === "collected"` wordt gecontroleerd, maar geannuleerde bestellingen worden doorgelaten.
* Exacte oplossing:
  ```typescript
  if (order.payment_status === "paid" || order.payment_status === "collected" || order.payment_status === "canceled" || order.status === "canceled") {
    return Response.json({ error: "order_not_payable" }, { status: 400 });
  }
  ```

---

5. `lov_finding_aff361f6df69c92c` [WARNING] — Betaling starten voor geannuleerde bestelling (Order Hosted Session)
* Categorie: `access_control`
* Bestand: `src/routes/api/payments/order-session.ts` (regels 50–53)
* Kwetsbaarheid: Controleert eveneens uitsluitend `order.payment_status === "paid"`.
* Exacte oplossing:
  ```typescript
  if (order.payment_status === "paid" || order.payment_status === "canceled" || order.status === "canceled") {
    return Response.json({ error: "order_not_payable" }, { status: 400 });
  }
  ```

---

6. `lov_finding_59cf6e7cff49d92c` [WARNING] — Afhaalpas downloaden voor geannuleerde bestelling
* Categorie: `access_control`
* Bestand: `src/routes/api/public/pickup/pass.ts` (regels 20–35) en `src/lib/orders/pickup-pass.server.ts`
* Kwetsbaarheid: De afhaalpasroute controleert de HMAC-handtekening op het order-UUID, maar checkt de orderstatus niet. Een klant wiens order geannuleerd is kan nog steeds de officiële PDF-afhaalpas met barcode en ophaaltijdstip downloaden en claimen bij de boerderijbalie.
* Exacte oplossing:
  In `src/routes/api/public/pickup/pass.ts` toevoegen:
  ```typescript
  if (order.status === "canceled" || order.payment_status === "canceled") {
    return new Response("Bestelling is geannuleerd.", { status: 410 });
  }
  ```

---

7. `lov_finding_9011582b9ca84649` [WARNING] — Ongepubliceerde of verwijderde artikelen bestellen
* Categorie: `access_control`
* Bestand: `src/lib/order.server.ts` (`persistOrder`, regels 50–65) en `src/lib/order-schema.ts`
* Kwetsbaarheid:
  ```typescript
  const { data: products, error: pErr } = await dbAdmin
    .from("products")
    .select("id, title, price_cents, stock_quantity")
    .eq("organisation_id", ORG_ID)
    .in("id", ids);
  ```
  De query controleert niet op `is_catalog = true` of `deleted_at IS NULL`. Iemand die via API-aanroep een product-ID van een intern concept of verwijderd product meestuurt, kan dit alsnog bestellen voor de server-opgeslagen prijs.
* Exacte oplossing:
  ```typescript
  const { data: products, error: pErr } = await dbAdmin
    .from("products")
    .select("id, title, price_cents, stock_quantity")
    .eq("organisation_id", ORG_ID)
    .eq("is_catalog", true)
    .is("deleted_at", null)
    .in("id", ids);
  ```

---

8. `lov_finding_cf8d19a317ff213a` [WARNING] — Medewerkers kunnen zichzelf Hoefjes-punten toekennen
* Categorie: `access_control`
* Bestand: `src/lib/hoefjes.functions.ts` en `src/lib/hoefjes-ledger.server.ts` (`checkInMember`)
* Kwetsbaarheid: Een ingelogde medewerker met scanrechten kan bij het scannen zijn eigen `memberId` opgeven. Er is geen controle of de scanner dezelfde persoon is als de bezoeker, waardoor personeel dagelijks punten kan farmen zonder bezoek.
* Exacte oplossing:
  In `checkInMember` vóór het toekennen van het punt:
  ```typescript
  if (staff.userId === memberId) {
    throw new Error("Medewerkers kunnen zichzelf geen Hoefjes toekennen.");
  }
  ```

---

9. `lov_finding_25fcea4b59400284` [WARNING] — Bluesky-handles lekken naar serverlogs
* Categorie: `exposed_data`
* Bestand: `src/routes/api/auth/bluesky.ts` (regel 36)
* Kwetsbaarheid:
  ```typescript
  console.error("[bluesky-oauth] start mislukt:", handle, error);
  ```
  Wanneer een bezoeker een e-mailadres of privacygevoelig token in het handlevuld typt en de aanroep faalt, komt deze letterlijk in de serverdiagnoselogboeken terecht.
* Exacte oplossing:
  Verwijder `handle` uit de log call:
  ```typescript
  console.error("[bluesky-oauth] start mislukt:", error);
  ```

---

10. `lov_finding_9aea286b78d5a430` [WARNING] — Paginacontext-injectie in AI-chat
* Categorie: `unsafe_input`
* Bestand: `src/routes/api/chat.ts` (regels 272–278)
* Kwetsbaarheid:
  ```typescript
  const currentRoute = typeof body.currentRoute === "string" && /^\/[a-z0-9\-/_.]{0,120}$/i.test(body.currentRoute) ? body.currentRoute : null;
  if (currentRoute) {
    system = `${system}\n- PAGINACONTEXT: de bezoeker bekijkt nu de pagina ${currentRoute}...`;
  }
  ```
  Hoewel er een regex op zit, kan een kwaadwillende bezoeker gemanipuleerde paden sturen die instructies nabootsen.
* Exacte oplossing:
  Valideer `currentRoute` tegen een harde allowlist van geldige routes (`/`, `/dieren`, `/contact`, `/activiteiten`, `/verjaardagen`, `/school`, `/rout`, `/webshop`, `/moestuin`, etc.) of strip alles wat geen statische bekende route is.

---

11. `lov_finding_eabe66bafb6517d9` [WARNING] — Return-URL origin spoofing bij Stripe Checkout
* Categorie: `unsafe_input`
* Bestand: `src/routes/api/checkout/create-session.ts` (regels 96–115)
* Kwetsbaarheid:
  ```typescript
  const allowed = o.protocol === "https:" && (
    host === "maximilien.brussels" ||
    host === "www.maximilien.brussels" ||
    host.endsWith(".lovableproject.com") ||
    host.endsWith(".lovable.app")
  );
  ```
  Elk willekeurig ander project op `lovable.app` of `lovableproject.com` wordt geaccepteerd als `origin`. Een aanvaller kan een koper na afhandeling omleiden naar een phishingpagina op een ander subdomein.
* Exacte oplossing:
  Beperk `allowed` uitsluitend tot het productiedomein en het unieke actieve preview-project:
  ```typescript
  const allowed = o.protocol === "https:" && (
    host === "maximilien.brussels" ||
    host === "www.maximilien.brussels" ||
    host === "id-preview--7bf84350-82f3-4956-a767-31b9ac0ddaef.lovable.app"
  );
  ```

---

12. `lov_finding_ee93067fa63dd34d` [WARNING] — Publieke certificaatcontrole kan het beheerders-auditlog overspoelen
* Categorie: `abusable_endpoints`
* Bestand: `src/lib/verify.functions.ts` (regels 6–21 & 55–60)
* Kwetsbaarheid: Iedereen op internet kan `verifyCertificaat` aanroepen. Zelfs wanneer een verzoek rate-limited wordt (`limit: 60/uur`), roept de route `logVerification` aan, wat een `INSERT` in `audit_log` doet. Een aanvaller kan met verschillende IP-adressen willekeurige strings injecteren in `summary` en `details`, waardoor het personeelslogboek vervuild raakt.
* Exacte oplossing:
  Log publieke opzoekingen niet in de centrale `audit_log` (die bedoeld is voor acties van medewerkers), of log mislukte/rate-limited pogingen uitsluitend in een tijdelijke in-memory rate-limiter / ephemeral log.

---

13. `lov_finding_f96123acee725e3a` [WARNING] — Uitnodigingsmails naar willekeurige adressen door teammanagers
* Categorie: `abusable_endpoints`
* Bestand: `src/lib/rights.functions.ts` (`addPortalUser`, regels 480–555)
* Kwetsbaarheid: Een teammanager kan elk willekeurig extern e-mailadres invoeren en een uitnodigingslink versturen. Als het account van een manager gecompromitteerd is, kan de mailserver gebruikt worden voor onbeperkte uitnodigingen.
* Exacte oplossing:
  Versterk `assertInviteBudget`: beperk het aantal uitnodigingen per manager per dag (bv. max 10 per 24 uur) en controleer of het domein niet op een interne blocklist staat.

---

DEEL 2: Functionele To-Do & Roadmap (Volledig Gespecificeerd)

1. Officiële Google Wallet Vector Badges
* Probleem: `src/components/pass/GoogleWalletButton.tsx` (ledenpas) tekende een eigen nagemaakte `WalletGlyph` met gekleurde blokjes; `src/components/GoogleWalletButton.tsx` (tickets) gebruikte een generiek Lucide-portemonnee-icoon.
* Oplossing: Integreer de officiële meertalige Google SVG-assets (`nl_add_to_google_wallet_wallet-button.svg`, `frFR_...`, `enUS_...`) met het officiële 4-kleuren Google Wallet-logo en de zwarte pilvorm `#1F1F1F` (`rx="24.5"`).

2. Dynamische Seizoensmotieven in Google Wallet Passen
* Probleem: `src/lib/google-wallet.server.ts` (regel ~304) gebruikt momenteel een statische `wallet-member-hero.jpg`.
* Oplossing:
  - Koppel `cardThemeFor(new Date())` (uit `src/lib/card-theme.ts`).
  - Wissel de `heroImage` op basis van het actieve seizoen/feestdag (Lente, Zomer, Herfst, Winter, Pasen, Sinterklaas, Kerst, Suikerfeest).
  - Voeg in `textModulesData` een themamodule toe (`Seizoen: Lente 2026`) en een seizoensgroet in `messages`.

3. Live Google Wallet REST-synchronisatie na Hoefjes-scan
* Probleem: Wanneer een kassamedewerker via de scanner een punt toekent in `hoefjes-ledger.server.ts`, wordt het saldo in Neon Postgres bijgewerkt, maar Google Wallet toont pas het nieuwe aantal als de pas handmatig herladen wordt.
* Oplossing:
  - Roep `src/lib/wallet-member-sync.server.ts` aan na de geslaagde transactie.
  - Voer een PATCH uit naar `https://walletobjects.googleapis.com/walletobjects/v1/loyaltyObject/${issuerId}.hooi_${memberId}` met het nieuwe `loyaltyPoints`-saldo.
  - Cruciaal: Wikkel dit in een `try/catch`; een netwerk- of Google-fout mag de lokale transactie nooit terugdraaien.

4. Roterende, Tijdgebonden QR-code (Anti-Screenshot Beveiliging)
* Probleem: De klantenkaart op `/pass` en in het profiel toont nu een statisch token `fermemaximilien:customer:{uuid}`. Bezoekers kunnen een screenshot doorsturen naar vrienden om punten te claimen.
* Oplossing:
  - Genereer een HMAC-SHA256 token: `fermemaximilien:customer:{uuid}:{timestamp}:{hmac}`.
  - Laat de QR-code in de frontend elke 60 seconden verversen.
  - De scanner valideert dat `timestamp` maximaal 90 seconden oud is en dat de handtekening klopt met `AUTH_SECRET`.

5. Beheerdersinterface Hoefjes (`HoefjesManager.tsx`)
* Probleem: Medewerkers kunnen nu alleen punten scannen, maar nog geen administratieve correcties doen (bijv. bij een vergeten scan of klacht).
* Oplossing:
  - Koppel `src/components/portal/HoefjesManager.tsx` aan het personeelsportaal (`/beheer`).
  - Mogelijkheid om op naam of e-mail te zoeken, geschiedenis in te zien en handmatig punten toe te voegen/af te trekken met verplichte opgave van reden (`reason`) en logging.

6. Franse Educatieve Dierfiches
* Probleem: `src/lib/species-worksheet.ts` en `species-worksheet-pdf.ts` bevatten complete observatieopdrachten en vragen in het Nederlands en Engels, maar de Franse educatieve vertalingen moeten nog compleet aangevuld worden voor Brusselse scholen.

7. Visuele HTML Sitemap
* Probleem: Er is een machine-leesbare `/sitemap.xml`, maar nog geen publieke HTML-sitemappagina (`/sitemap`) in de footer met gestructureerde links voor bezoekers en zoekmachines.

8. Volledige Onafhankelijkheid van Lovable AI Gateway voor Audio
* Probleem: `/api/transcribe` en `/api/speak` gebruiken nog `ai.gateway.lovable.dev` met `LOVABLE_API_KEY`.
* Oplossing:
  - Zet `/api/transcribe` om naar een directe aanroep naar Whisper (via Infomaniak AI of OpenAI met eigen sleutel).
  - Zet `/api/speak` om naar directe TTS.

---

DEEL 3: Architectuur & Infrastructuur (100% Eigen Beheer)

| Component | Huidige Leverancier & Configuratie |
| :--- | :--- |
| Frontend & Framework | TanStack Start v1 (React 19, Vite 7, SSR/Edge, `createServerFn`) |
| Styling | Tailwind CSS v4 via `src/styles.css` (geen verouderde `tailwind.config.js`) |
| Media & Opslag | 167 media-assets op Scaleway S3 Parijs (`maximilien-media.s3.fr-par.scw.cloud`), 0% op Lovable |
| Database | Neon PostgreSQL via `src/lib/neon.server.ts` (`DATABASE_URL` / `NEON_DATABASE_URL`), browser via `@neondatabase/postgrest-js` |
| Authenticatie | Volledig lokaal: bcrypt wachtwoorden, eigen JWT `maximilien.session`, Google OAuth via directe API, Bluesky OAuth |
| E-mail | Brevo direct via `BREVO_API_KEY` (`api.brevo.com/v3`), fail-closed welkomstmail claims |
| Google Wallet | Google Service Account direct (`GOOGLE_WALLET_CLIENT_EMAIL`, `GOOGLE_WALLET_PRIVATE_KEY`, Issuer `3388000000023193763`) |
| AI Tekst-Chat | Infomaniak AI (`INFOMANIAK_API_KEY`, `INFOMANIAK_PRODUCT_ID`) |

---

DEEL 4: Volledig Overzicht van Omgevingsvariabelen (Secrets)

Voor deployment op Vercel of een eigen server zijn deze variabelen vereist:

1. Database:
   - `DATABASE_URL` (of `NEON_DATABASE_URL`): directe connectiestring naar Neon PostgreSQL.
2. Scaleway S3 (Media):
   - `S3_ENDPOINT`: `https://s3.fr-par.scw.cloud`
   - `S3_REGION`: `fr-par`
   - `S3_BUCKET_NAME`: `maximilien-media`
   - `S3_ACCESS_KEY`: Scaleway Access Key
   - `S3_SECRET_KEY`: Scaleway Secret Key
   - `S3_PUBLIC_URL_PREFIX`: `https://maximilien-media.s3.fr-par.scw.cloud`
3. E-mail (Brevo):
   - `BREVO_API_KEY`: directe Brevo API-sleutel
   - `BREVO_SENDER_NAME`: `La Ferme du parc Maximilien`
   - `BREVO_SENDER_EMAIL`: officieel afzendadres
   - `BREVO_REPLY_TO`: `info@lafermeduparcmaximilien.be`
4. Google Wallet:
   - `GOOGLE_WALLET_ISSUER_ID`: `3388000000023193763`
   - `GOOGLE_WALLET_CLIENT_EMAIL` (of `GOOGLE_SERVICE_ACCOUNT_EMAIL`): `wallet-generator@routbe.iam.gserviceaccount.com`
   - `GOOGLE_WALLET_PRIVATE_KEY`: RSA private key (met `\n` of echte newlines)
5. AI & Chat:
   - `INFOMANIAK_API_KEY`: Infomaniak AI token
   - `INFOMANIAK_PRODUCT_ID`: Infomaniak product ID
6. Sessie & Beveiliging:
   - `AUTH_SECRET`: geheime sleutel voor sessie-cookies en HMAC tokens.
7. Stripe:
   - `STRIPE_SECRET_KEY` & `STRIPE_WEBHOOK_SECRET`

---

DEEL 5: Kritieke Ontwikkelaarsregels & Huidige Teststatus

1. NOOIT `maxSize` toevoegen aan rolldown/vite `codeSplitting` groepen in `vite.config.ts`:
   - Dit veroorzaakt circulaire brokken tussen `lucide-react` en `better-auth`, waardoor de applicatie crasht met een leeg wit scherm bij start (`ReferenceError: Cannot access 'APIError$1' before initialization`).
2. Database Trigger Behoud:
   - De PostgreSQL trigger `trg_sync_app_user_to_profile` op `app_users` moet actief blijven, zodat elk Google- of e-mailaccount direct een profielrij heeft en nooit meer een 404 geeft bij het genereren van een Wallet-pas.
3. Teststatus:
   - Alle 116 Vitest tests over 23 testbestanden slagen momenteel 100% (`bun run test`).
   - Git working tree is schoon en staat op commit `215d0f4 Gefixt: profielsync en 8 leden`.

Met dit dossier is werkelijk alles gedocumenteerd en kan iedereen na deze chat exact verdergaan waar we gebleven zijn.