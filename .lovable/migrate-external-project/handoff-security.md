Hier is het ultieme, uitputtende meesterdossier van alle openstaande beveiligingsrisico's, niet-afgeronde taken en de volledige project-to-do. Alles is geanalyseerd tot op bestands- en codeniveau, zodat geen enkel detail verloren gaat.

---

DEEL 1: De 11 Actieve Beveiligingsrisico's (Exacte Fout + Oplossing)

1. `lov_finding_462bd4b5c8909baf` (CRITIEK): Persoonsgegevens inzien via boekingsreferentie
* Bestand: `src/lib/booking.functions.ts` (`getBookingStatus`) & `src/lib/booking-payment.server.ts`
* Het gevaar: Iedereen kan met een willekeurige 6-tekens referentie (bijv. `A3F9B2`) de volledige naam, het e-mailadres, datum en bedrag van andermans zaal- of verjaardagsboeking opvragen zonder authenticatie.
* De oplossing:
  1. Nooit volledige PII (naam, e-mail) publiek retourneren via referentie alleen.
  2. Maskeer de gegevens (bv. `J*** D***` en `j***@g***.com`) of vereis dat de opvrager het bijbehorende e-mailadres invoert ter verificatie voor de details zichtbaar worden.
  3. Genereer bij nieuwe boekingen een cryptografisch token (`access_token` van 32 bytes) in de unieke bevestigingslink naar de klant, i.p.v. alleen de korte 6-tekens referentie.

---

2. `lov_finding_fd674ea895d0e53b` (CRITIEK): Bestellingen gemarkeerd als 'paid' vóór overschrijving binnen is
* Bestand: `src/lib/stripe-webhook.server.ts` (regel 128–131)
* Het gevaar:
  ```typescript
  if (session.payment_status === "paid" || session.status === "complete") {
    await handleCheckoutCompleted(session);
  }
  ```
  Bij betaalmethodes zoals bankoverschrijving (`customer_balance`) geeft Stripe `status: "complete"`, maar `payment_status: "unpaid"`. Door de `|| session.status === "complete"` wordt `finalizePaidOrder` direct uitgevoerd, krijgt de klant een factuur en bevestiging, en denkt het personeel dat de bestelling al betaald is.
* De oplossing:
  Wijzig de voorwaarde strikt naar:
  ```typescript
  if (session.payment_status === "paid") {
    await handleCheckoutCompleted(session);
  }
  ```
  Bij `payment_status !== "paid"` mag de bestelling hoogstens op `pending_transfer` gezet worden, nooit op `paid`.

---

3. `lov_finding_cf8d19a317ff213a` (WAARSCHUWING): Medewerkers kunnen zichzelf Hoefjes toekennen
* Bestand: `src/lib/hoefjes.functions.ts` & `src/lib/hoefjes-ledger.server.ts` (`checkInMember`)
* Het gevaar: Een ingelogde medewerker kan via de scanfunctie zijn eigen `memberId` meesturen en zo elke dag automatisch een punt aan zijn eigen profiel toevoegen zonder daadwerkelijk een bezoek te brengen.
* De oplossing:
  Voeg in `checkInMember` vóór de database-transactie een fraudeblokkade toe:
  ```typescript
  if (staff.userId === memberId) {
    throw new Error("Medewerkers kunnen zichzelf geen Hoefjes toekennen.");
  }
  ```

---

4. `lov_finding_25fcea4b59400284` (WAARSCHUWING): Bluesky-handles lekken naar serverlogs
* Bestand: `src/routes/api/auth/bluesky.ts` (regel 36)
* Het gevaar:
  ```typescript
  console.error("[bluesky-oauth] start mislukt:", handle, error);
  ```
  Als een bezoeker een e-mailadres of gevoelige invoer typt in het Bluesky-veld, wordt deze letterlijk weggeschreven naar de serverdiagnoselogboeken.
* De oplossing:
  Verwijder de ruwe `handle` uit de log-aanroep:
  ```typescript
  console.error("[bluesky-oauth] start mislukt:", error);
  ```

---

5. `lov_finding_9aea286b78d5a430` (WAARSCHUWING): Paginacontext-injectie in AI-chat
* Bestand: `src/routes/api/chat.ts` (regel 277)
* Het gevaar: De client stuurt `currentRoute` mee en de server plakt deze ongevalideerd rechtstreeks in de systeemprompt:
  ```typescript
  system = `${system}\n- PAGINACONTEXT: de bezoeker bekijkt nu de pagina ${currentRoute}...`;
  ```
  Een aanvaller kan via de route-parameter instructies injecteren om de assistent te manipuleren.
* De oplossing:
  Valideer `currentRoute` strikt tegen een allowlist van bekende paden (`/`, `/dieren`, `/activiteiten`, `/verjaardagen`, `/contact`, `/rout`, `/webshop`, enz.) of saniteer met een strikte regex (`/^[a-z0-9\-\/_]{1,60}$/i`). Bij twijfel: weigeren of leeg laten.

---

6. `lov_finding_eabe66bafb6517d9` (WAARSCHUWING): Return-URL origin spoofing bij Stripe Checkout
* Bestand: `src/routes/api/checkout/create-session.ts` (regel 95–115)
* Het gevaar: De route accepteert willekeurige `lovable.app`- of `lovableproject.com`-subdomeinen als `Origin`. Een kwaadwillende kan kopers na betaling omleiden naar een ander project/valse pagina.
* De oplossing:
  Beperk toegestane origins uitsluitend tot het officiële productiedomein (`https://maximilien.brussels` / `https://www.lafermeduparcmaximilien.be`) en de actuele actieve preview-URL uit de serverconfiguratie.

---

7, 8 & 11. `lov_finding_da4b01e38afba122`, `lov_finding_13b058a71c1eb90f` & `lov_finding_aff361f6df69c92c`: Geannuleerde bestellingen kunnen alsnog betaald worden
* Bestanden:
  1. `src/routes/api/checkout/create-session.ts` (regel 35)
  2. `src/routes/api/stripe/create-payment-intent.ts` (regel 35)
  3. `src/routes/api/payments/order-session.ts` (regel 35)
* Het gevaar: De routes controleren alleen of een bestelling al betaald is (`order.payment_status === "paid"`), maar niet of de bestelling door medewerkers is geannuleerd (`order.status === "canceled"` of `order.payment_status === "canceled"`). Klanten met een oude link kunnen alsnog afrekenen voor geannuleerde items.
* De oplossing:
  Blokkeer geannuleerde orders in alle drie de endpoints:
  ```typescript
  if (order.payment_status === "paid" || order.payment_status === "canceled" || order.status === "canceled") {
    return Response.json({ error: "order_not_payable" }, { status: 400 });
  }
  ```

---

9. `lov_finding_59cf6e7cff49d92c`: Ophaalpas downloaden voor geannuleerde bestellingen
* Bestand: `src/routes/api/public/pickup/pass.ts` & `src/lib/orders/pickup-pass.server.ts`
* Het gevaar: Een bezoeker met een oude link kan nog steeds een PDF-afhaalticket genereren, zelfs nadat de bestelling door de boerderij is geannuleerd.
* De oplossing:
  Controleer de status in `loadPickupOrder`:
  ```typescript
  if (order.status === "canceled" || order.payment_status === "canceled") {
    return new Response("Bestelling is geannuleerd", { status: 410 });
  }
  ```

---

10. `lov_finding_9011582b9ca84649`: Ongepubliceerde of verwijderde webshopproducten bestellen
* Bestand: `src/lib/order.server.ts` (`persistOrder`, regel 55–60)
* Het gevaar:
  ```typescript
  dbAdmin.from("products").select(...).eq("organisation_id", ORG_ID).in("id", ids)
  ```
  Er wordt niet gecontroleerd op `is_catalog = true` of `deleted_at IS NULL`. Iemand die het ID kent van een conceptproduct of verwijderd artikel kan dit alsnog bestellen.
* De oplossing:
  Breid de query uit:
  ```typescript
  dbAdmin
    .from("products")
    .select("id, title, price_cents, stock_quantity")
    .eq("organisation_id", ORG_ID)
    .eq("is_catalog", true)
    .is("deleted_at", null)
    .in("id", ids);
  ```

---

DEEL 2: Google Wallet & Klantenkaart To-Do

1. Officiële Google Wallet Badges:
   - Vervang de zelfgetekende `WalletGlyph` in `src/components/pass/GoogleWalletButton.tsx` en het Lucide-icoon in `src/components/GoogleWalletButton.tsx` door de officiële, meertalige Google Wallet-vectorbuttons (`nl_add_to_google_wallet_wallet-button.svg`, `frFR_...`, `enUS_...`) conform de Google Brand Guidelines.
2. Dynamische Seizoensthema's in Google Wallet:
   - Koppel `cardThemeFor(new Date())` (uit `src/lib/card-theme.ts`) in `src/lib/google-wallet.server.ts`.
   - Zorg dat `heroImage` per seizoen wisselt (lente, zomer, herfst, winter, kerst, ramadan, etc.) en voeg een themategel (`Seizoen: Lente`) en seizoensgroet toe aan `textModulesData` en `messages`.
3. Live REST-sync na Hoefjes-scan:
   - Zodra de kassascanner een Hoefje toekent via `hoefjes-ledger.server.ts`, moet `src/lib/wallet-member-sync.server.ts` via een asynchrone PATCH naar `loyaltyObject/{issuerId}.hooi_{memberId}` het saldo direct bijwerken in Google Wallet.
   - Belangrijk: een netwerkfout naar Google mag de lokale databasetransactie nooit terugdraaien.
4. EventTicket vs Loyalty scheiding:
   - Zorg dat evenementtickets (`maximilien_event_v1`) en verjaardagspassen strikt gescheiden blijven van de lidmaatschapskaart (`maximilien_loyalty_v1`).

---

DEEL 3: Hoefjes, Veldscanner & Anti-Fraude

1. Roterend, Gesigneerd QR-Token (Anti-Screenshot):
   - De QR-code op `/pass` en in het account toont nu nog een statisch UUID (`fermemaximilien:customer:{uuid}`).
   - Maak een HMAC-gesigneerd token met tijdstempel (geldig voor bijv. 60–120 seconden) dat automatisch ververst. Dit voorkomt dat bezoekers een screenshot delen om frauduleus punten te claimen.
2. Beheerderspaneel voor Hoefjes (`HoefjesManager.tsx`):
   - Bouw in het personeelsportaal een overzicht waar medewerkers handmatig punten kunnen corrigeren (met verplicht invoerveld voor de reden en audit-logging).
3. Dagelijkse Limiet & Zelf-scan Preventie:
   - De unieke index `(user_id, day)` in `hoefjes_transactions` bewaakt de limiet van 1 Hoefje per Brusselse kalenderdag.
   - Voeg de hierboven genoemde check toe (`staff.userId !== memberId`).

---

DEEL 4: Oude Site Migratie & Meertalige Content

1. Franse Educatieve Dierfiches:
   - `src/lib/species-worksheet.ts` en `species-worksheet-pdf.ts` bevatten al Nederlandse en Engelse fiches.
   - De Franse vertalingen van de educatieve observatieopdrachten en boerderijvragen moeten nog compleet aangevuld worden zodat leerkrachten en scholen in Brussel ze 100% in het Frans kunnen downloaden.
2. Visuele HTML Sitemap:
   - Er is al een XML-sitemap (`/sitemap.xml`), maar nog geen publieke overzichtspagina (`/sitemap`) in de footer met overzichtelijke categorieën voor bezoekers en zoekmachines.
3. ROUT & Fair Tech SEO / GEO:
   - De pagina's (`/nl/rout`, `/fr/rout`, `/en/rout`) zijn gebouwd.
   - Controleer of gestructureerde data (Schema.org `Organization` en `Article`) overal correct is ingesteld voor maximale vindbaarheid.

---

DEEL 5: Zero-Vendor Lock-in & Externe Diensten

1. Audio Routes (`/api/transcribe` & `/api/speak`):
   - Deze twee routes gebruiken nog de Lovable AI Gateway.
   - Zet deze om naar een eigen directe sleutel (bv. Infomaniak Whisper/TTS of OpenAI API-key) zodat ook spraak 100% onafhankelijk van Lovable draait.
2. Reeds 100% Eigen Infrastructuur (Geverifieerd):
   - Media: 167 assets staan op Scaleway S3 Parijs (`maximilien-media.s3.fr-par.scw.cloud`).
   - Database & Auth: Neon PostgreSQL (`DATABASE_URL`, lokale bcrypt-wachtwoorden, eigen JWT `maximilien.session`).
   - E-mail: Brevo via directe API-sleutel (`BREVO_API_KEY`).
   - Wallet: Direct via Google Service Account API (`3388000000023193763`).

---

Dit overzicht dekt alles wat er ligt: alle 11 specifieke beveiligingskwetsbaarheden met hun exacte code-oplossing, de Wallet- en scanverfijningen, de meertalige fiches en de onafhankelijke audio-koppeling.