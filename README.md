# kitty-appar

Ett gemensamt hem för små webbappar: **ett GitHub-repo** och **ett Firebase-projekt** (`kitty-appar`), i stället för ett nytt Firebase-projekt per app. Gratisplanen i Firebase tillåter bara ungefär 5–10 projekt per konto, så nya småappar läggs här.

Serielistan (`kittykatten/serielistan`, eget Firebase-projekt `serielistan`) och Bokhyllan har egna projekt och ska ligga kvar där de är.

## Appar

| App | Adress | Mapp | Databas | Användare |
|---|---|---|---|---|
| Lånet | `/kitty-appar/lan/` | `lan/` | `apps/lan` | ägaren och låntagaren |

## Hur det hänger ihop

- **Hosting:** GitHub Pages från grenen `main`. Inget byggsteg: vanlig HTML, CSS och JavaScript.
- **Firebase:** Google-inloggning och Cloud Firestore i projektet `kitty-appar`, gratisplanen (Spark), inget kort kopplat. Konfigurationen ligger i `shared/firebase-config.js` (den är inte hemlig).
- **Bibliotek:** Firebase och SheetJS ligger färdigpaketerade i `shared/vendor/` (byggda med esbuild från npm: firebase 11.10.0, xlsx 0.18.5), så appen hämtar inget från andra sajter.
- **Databasregler:** `firestore.rules`. E-postadresserna står som platshållare här och fylls bara i Firebase-konsolen (Firestore → Rules), eftersom repot är publikt.

## Regler för nya appar

1. Ny mapp i roten, t.ex. `bocker/`, med egen `index.html`.
2. Appens data under `apps/<app>` i Firestore. Aldrig i roten, och aldrig i en annan apps del.
3. Ett eget avsnitt i `firestore.rules` med egna funktioner för vem som får läsa och skriva. Allt som inte uttryckligen är tillåtet är stängt.
4. Inga personuppgifter i koden: namn, kontonummer, belopp och e-postadresser ligger i databasen eller i konsolens regler.
5. Lägg till appen i tabellen ovan och på startsidan `index.html`.
6. **Datum visas aldrig i amerikanskt format.** Använd inte webbläsarens `<input type="date">` eller `type="month"` (de följer enhetens språk och kan visa mm/dd/yyyy). Använd egna väljare för dag, månad och år på svenska, som `dateField` i `lan/app.js`. I text: "21 dec 2026" eller "21 december 2026"; i export: 2026-12-21.
7. **Varje app ska gå att installera** på Android och i Windows (Chrome/Edge): egen `manifest.webmanifest`, ikoner i 192 och 512 px och en `sw.js` utan cache, som i `lan/`.
8. Kvoterna (1 GB lagring, 50 000 läsningar och 20 000 skrivningar per dag) delas mellan apparna. Småappar använder en bråkdel.

## Lånet

- Ägaren registrerar betalningar direkt, som insättning eller avdrag/kvittning.
- Låntagaren trycker på "Jag har betalat". Betalningen hamnar i `apps/lan/pending` och räknas först när ägaren godkänner den (då flyttas den till `apps/lan/payments`). Reglerna gör att låntagaren inte kan skriva i `payments`.
- Lånets uppgifter (namn, belopp, datum, mål, konto) ligger i dokumentet `apps/lan` och ändras under Inställningar.
- Målet räknas löpande: antal hela månader sedan målstarten gånger månadsmålet, jämfört med totalt återbetalt.
- Testläge utan Firebase: `lan/?demo=agare` eller `lan/?demo=lantagare` (exempeldata i minnet).
