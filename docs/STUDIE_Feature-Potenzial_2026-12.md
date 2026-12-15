# Munchies Maps – Feature- und Potenzialstudie

Stand: Dezember 2026 · Grundlage: Code-Analyse (`index.html`, `js/`, `fetch_data/`, Workflows), UI-Durchgang
(Mobil + Desktop), Datenauswertung der GeoJSON-Dateien, Wettbewerbsrecherche (siehe Quellen).
Nutzungsdaten lagen nicht vor – Prioritäten sind begründete Hypothesen (Validierung: Kapitel 9).

---

## Kurzfassung

1. **Das Kernversprechen ist noch nicht eingelöst.** „Night-friendly“ heißt heute: Badge 🌙 = *irgendwann
   in der Woche um 21:00 offen* – und das Badge ist **standardmäßig aus**. Es gibt kein „jetzt offen“ und kein
   „offen, wenn ich dort ankomme“. Hier liegt das größte Potenzial, fast ohne Backend-Aufwand.
2. **„Offen bei Ankunft“ allein ist keine Innovation mehr.** Route Companion, UltraPace und BikepackPro können
   das schon. Munchies muss es haben, gewinnt aber woanders: **Zeit sichtbar machen** (Nacht-Timeline,
   Versorgungslücken), **Wetter × Ort × Zeit**, **ehrliche Unsicherheit**, **Nachtfahrende als Datenquelle für
   OSM** und **Events ohne Account**.
3. **UI überschaubar halten:** 2 Modi (*Jetzt* / *Route*) statt Einstellungen, 5 Bedürfnis-Chips statt
   10 OSM-Kategorien, ein Zeit-Regler statt drei verschachtelter Nacht-Checkboxen, Liste als Bottom Sheet.
4. **Backend: drei echte Risiken.** (a) Offline-Kacheln von `tile.openstreetmap.org` verstoßen gegen die
   OSMF-Tile-Policy, (b) 685 MB Daten nähern sich dem 1-GB-Limit von GitHub Pages, (c) ~7.000 Zeilen
   Inline-Skript bremsen jede Weiterentwicklung.
5. **Positionierung:** *komoot plant Wege. Munchies plant die Nacht.* – die Karte für das **Wann**, nicht nur
   für das **Wo**.

---

## 1. Ausgangslage in Zahlen

| Bereich | Ist-Stand |
|---|---|
| Architektur | Statische PWA (Leaflet), kein eigenes Backend, Feedback via Google Apps Script, GA nach Consent |
| Daten | 33 Länder, 10 Kategorien, **~2,1 Mio. POIs** in ~5.000 GeoJSON-Dateien, **685 MB** (mit `indent=2`) |
| Aktualität | Overpass-Fetch per GitHub Actions, **monatlich** (Cron am 1.) |
| Code | `index.html` 7.354 Zeilen, davon ~7.000 Zeilen Inline-Skript; 37 `console.log` |
| Stark | Offline-Routen, Share-URLs, Regenradar mit Zugrichtung, 317 SEO-Seiten, CI + E2E-Tests, Plausibilitätscheck |
| Fehlt | Ortssuche, „jetzt offen“, Ankunftszeit (ETA), Listenansicht/Roadbook, Höhenprofil, Deutsch |

**Öffnungszeiten-Abdeckung (Deutschland, eigene Auswertung):**

| Kategorie | `opening_hours` vorhanden | `check_date` vorhanden |
|---|---|---|
| Supermärkte | 88 % | 15 % |
| Bäckereien & Cafés | 64 % | 16 % |
| Tankstellen | 58 % | 9 % |
| Fast Food | 55 % | 16 % |
| Kioske | 48 % | 15 % |
| Automaten | 18 % | 30 % |
| Toiletten | 13 % | 14 % |
| Unterkünfte | 6 % | 13 % |
| Trinkwasser | 4 % | 11 % |
| Unterstände | 0 % | 3 % |

Folge: Für Essen sind Zeitaussagen meist möglich, für Wasser/WC/Unterstände kaum. Unsicherheit muss im UI
sichtbar sein (→ Innovation I4), und die Community kann genau hier Daten liefern (→ I5).

---

## 2. Wer nutzt das wirklich?

| Persona | Situation | Kernfrage | Heute gelöst? |
|---|---|---|---|
| **A – Brevet/Ultra** | Plant Routen 200–1.200 km, fährt durch die Nacht | „Wo fülle ich zwischen 22 und 6 Uhr nach?“ | teilweise (statisches 🌙) |
| **B – Spontane Nachtfahrt** | Feierabend, Großstadt, Handy in der Hand | „Was ist **jetzt** offen in meiner Nähe?“ | nein |
| **C – Bikepacking/Touring** | Mehrtägig, Wasser + Schlafplatz | „Wo gibt's Wasser, WC, Unterstand für heute Nacht?“ | gut, aber Wasserdaten dünn |
| **D – Orga/Crew** | Brevet-Veranstalter:in, Nightride-Gruppe | „Wie gebe ich allen Route + Stopps mit?“ | teilweise (Link, Backup) |

**Jobs-to-be-done (in Reihenfolge der Wichtigkeit):**
1. **Lücke erkennen** – Wo auf der Route gibt es zu meiner Uhrzeit nichts?
2. **Nächster offener Stopp** – Wie weit, wie lange offen?
3. **Plan B** – Regen, Panne, Kälte: Wo unterstellen, wo Schlauch?
4. **Vertrauen** – Stimmt die Angabe noch?

**Sicherheit nachts ist nicht für alle gleich.** FLINTA\*-Fahrende gewichten oft belebte, beleuchtete,
besetzte Orte anders (die 24-h-Tankstelle als sicherer Hafen, nicht nur als Kalorienquelle). Das ist kein
Nischenthema, sondern ein Qualitätsmerkmal für alle: optionales Signal „beleuchtet & besetzt“ (`lit=yes`,
besetzte 24/7-Tankstelle statt Automat). Wichtig: als Information anbieten, nicht bevormunden.

---

## 3. Wo liegt das meiste Potenzial?

Bewertung: Nutzen ●–●●● · Aufwand S (Tage) / M (Wochen) / L (Monate) · FE = Frontend, BE = Backend/Pipeline

| # | Feature | Nutzen | Aufwand | Wo | Warum |
|---|---|---|---|---|---|
| 1 | **Zeit-Engine:** „offen jetzt“ + „offen bei Ankunft“ (Startzeit, Tempo) | ●●● | S–M | FE | Kernversprechen; `opening_hours.js` ist schon geladen (`getState`, `getNextChange`) |
| 2 | **Roadbook mit Versorgungslücken** (Liste nach Routen-km) | ●●● | M | FE | Steht in der Roadmap; erst mit #1 wirklich stark |
| 3 | **Nacht-Defaults + vereinfachte Filter** | ●●● | S | FE | Kostet fast nichts, macht den Zweck sofort sichtbar |
| 4 | **Ortssuche** | ●● | S | FE + Dienst | Heute keine Möglichkeit, einen Ort anzuspringen |
| 5 | **Wasser- und Rad-Notfall-Daten** erweitern | ●● | S | BE | Wasser ist der kritischste Bedarf, aktuell nur `amenity=drinking_water` |
| 6 | **Daten kompakt + Öffnungszeiten vorberechnet** | ●● | M | BE | Mobile Performance; Voraussetzung für schnelle Zeitfilter |
| 7 | **Regen × Unterstand entlang der Route** | ●● | M | FE | Einzigartig; Regen-Engine existiert bereits |
| 8 | **Rückkanal zu OSM** („war offen/zu/weg“) | ●● | M | FE (+BE) | Baut Datenvorsprung bei Nachtzeiten auf |
| 9 | **Event-Link mit persönlicher ETA** | ●● | M | FE (+BE S) | Verbreitung über Gruppen, Persona D |
| 10 | **Deutsch (i18n)** | ●● | M | FE | Großteil der Zielgruppe in DACH; `i18next` ist bereits eingebunden |

**Faustregel:** #1–#4 lösen das Versprechen ein (Pflicht). #7–#9 machen Munchies unverwechselbar (Kür).

---

## 4. Frontend – Usability

### 4.1 Befunde aus UI-Durchgang und Code

| # | Befund | Wirkung |
|---|---|---|
| F1 | Nacht-Badges standardmäßig **aus** (`Show Badges`) | Der Kernnutzen ist beim Erstbesuch unsichtbar |
| F2 | Erstbesuch: langes Intro-Modal **und** GA-Consent-Banner gleichzeitig | Zwei Entscheidungen, bevor man die Karte sieht |
| F3 | Graue Zahlen-Cluster (z. B. Berlin z13: Dutzende Kreise 31–270) | Keine Info, *was* drin ist und ob *etwas offen* ist |
| F4 | Drei verschachtelte Nacht-Checkboxen (Badges / ohne Badges ausblenden / fehlende Daten einbeziehen) | Schwer verständlich, Logik muss man lernen |
| F5 | Routen-Bereich: bis zu 11 Buttons + Select + Radius (zustandsabhängig) | Hohe kognitive Last beim wichtigsten Workflow |
| F6 | Expert:innen-Einstellungen (Cluster-Schwelle, Min-Zoom) im Hauptmenü | Rauschen für 95 % der Nutzenden |
| F7 | Dark Mode unter „Night-Features“ | Falscher Ort; sollte automatisch sein |
| F8 | Keine Ortssuche, keine Listenansicht | Alles nur über Karte + Popup |
| F9 | Popup zeigt bis zu 20 Roh-Tags; kein „offen bis …“ | Entscheidung braucht Interpretation |
| F10 | Nur Englisch; Tippfehler („Bakerys“) | Hürde für DACH-Zielgruppe |
| F11 | Favoriten/Ausblenden nur mit aktiver Route | Für Persona B/C nicht nutzbar |

### 4.2 Quick Wins (je ≤ 1–2 Tage)

- **Status statt Badge, standardmäßig an:** Marker zeigt *offen* (gefüllt) · *unbekannt* (Ring) · *zu*
  (grau). Immer Form + Farbe, nie nur Farbe (Barrierefreiheit).
- **Popup-Kopfzeile:** „🟢 offen bis 23:00“ / „🔴 öffnet 06:00“ / „⚪ keine Zeiten“. Roh-Tags hinter „Details“.
- **Ein Dreifach-Schalter** ersetzt F4: `Nur offen · Offen + unbekannt · Alle`.
- **Erstbesuch entschlacken:** 3 Zeilen + zwei Buttons („In meiner Nähe“ / „Route laden“). Consent erst
  danach als kleines Banner – oder ganz weg (→ Backend B9).
- **Cluster mit Aussage:** grüner Punkt/Ring, wenn mindestens ein offener POI enthalten ist.
- **Dark Mode automatisch** nach Systemeinstellung oder Sonnenuntergang (`SunCalc` ist schon geladen).
- **Cluster-Schwelle/Min-Zoom** unter „Erweitert“ verschieben.
- **Touch-Ziele ≥ 48 px** (Handschuhe, Kälte, Dunkelheit).
- Tippfehler korrigieren, `console.log` aus dem Produktivcode entfernen.

### 4.3 Größere Umbauten

- **Bottom Sheet mit Liste:** *Jetzt*-Modus sortiert nach Distanz, *Route*-Modus nach Routen-km. Einhändig
  bedienbar, Karte bleibt sichtbar.
- **Routen-Workflow als Zustandsautomat:** ohne Route nur „Route laden“ (Drag & Drop, Datei, Teilen-Ziel);
  mit Route Roadbook im Sheet, Speichern/Export/Löschen im „⋯“-Menü.
- **Teilen-Ziel (Web Share Target):** GPX aus komoot/RWGPS-App direkt „an Munchies teilen“ (Android/Chrome;
  iOS unterstützt das nicht).
- **ETA mit Höhenmetern:** Die meisten GPX enthalten `ele`; einfaches Modell (Grundtempo + Zuschlag pro
  100 Hm) reicht für realistische Ankunftszeiten.
- **Deutsch + Englisch** über das vorhandene `i18next`.
- **Nachtsicht-Modus (rot):** wie bei Astronomie-Apps – schont die Dunkeladaption beim Blick aufs Handy.

---

## 5. Wie bleibt das UI überschaubar?

### Sieben Prinzipien

1. **Eine Leitfrage:** „Was ist offen – jetzt oder wenn ich dort bin?“ Jedes Element muss darauf einzahlen.
2. **Modi statt Einstellungen:** `Jetzt` und `Route`. „Unterwegs“ ergibt sich automatisch (Route + GPS an).
3. **Bedürfnisse statt OSM-Kategorien:** 5 Chips – *Essen · Wasser · WC · Schlafen/Schutz · Rad-Notfall*.
   Unterkategorien nur bei Bedarf (aufklappen).
4. **Zeit ist der einzige große Regler:** Chip „Jetzt ▾“ bzw. „Start Sa 18:00 · 25 km/h ▾“.
5. **Gute Defaults statt Optionen:** Cluster, Min-Zoom, Dark Mode automatisch. Rest hinter „⋯“.
6. **Karte für Überblick, Liste für Entscheidungen.**
7. **Feature-Budget:** Ein neues Bedienelement kommt nur, wenn ein altes geht oder hinter einem Modus
   verschwindet. Maximal 4 schwebende Buttons.

### Zielbild (mobil)

```
Modus „Jetzt"                          Modus „Route"
┌─────────────────────────────┐        ┌─────────────────────────────┐
│ 🔍 Ort suchen…          ⋯   │        │ Start Sa 18:00 · 25 km/h ▾  │
│ [Jetzt ▾] Essen Wasser WC ⛺ 🔧│        │ Essen Wasser WC ⛺ 🔧          │
│                             │        │      (Karte + Route,        │
│   (Karte)  ● offen          │        │   Lücken rot markiert)      │
│            ◐ unbekannt   ☁  │        │                          ☁  │
│            ○ zu          ◎  │        │                          ◎  │
├─────────────────────────────┤        ├─────────────────────────────┤
│ ▔▔▔ 3 offen im Umkreis 2 km │        │ km 142 ● Aral 24h     ~23:40│
│ ● Aral 24h       · 0,8 km   │        │ km 168 ⚠ 63 km ohne Wasser  │
│ ● Späti  bis 2:00 · 1,4 km  │        │        (00:40–03:10)        │
└─────────────────────────────┘        │ km 231 ◐ Friedhof-Hahn ~02:50│
                                       └─────────────────────────────┘
```

---

## 6. Backend – notwendige Anpassungen

### 6.1 Muss (Risiken)

| # | Problem | Lösung |
|---|---|---|
| B1 | **Offline-Snapshot lädt Kacheln von `tile.openstreetmap.org`.** Die OSMF-Tile-Policy verbietet Prefetch/„Gebiet offline speichern“ ausdrücklich; Sperren ohne Vorwarnung möglich – dann wäre auch die Online-Karte betroffen. | Anbieter mit expliziter Offline-Erlaubnis oder eigene Kacheln (z. B. PMTiles auf Object Storage/CDN). |
| B2 | **Hosting-Grenzen.** Veröffentlichte GitHub-Pages-Seiten dürfen max. 1 GB groß sein; die Daten haben 685 MB. Das Repo (210 MB gepackt) wächst mit jedem monatlichen Voll-Update. | Sofort: minifizieren (gemessen: 685 → **385 MB**, gzip **58 MB**). Mittelfristig: Daten aus Git heraus (Object Storage/Releases). |
| B3 | **~7.000 Zeilen Inline-Skript**, CSP mit `'unsafe-inline'` | Module + Build-Schritt (esbuild/Vite); Voraussetzung für alle größeren Features (steht in der Roadmap). |
| B4 | Feedback-Endpunkt ohne Rate-Limit | Rate-Limit + Längenprüfung im Apps Script (steht in der Roadmap). |

*Annahme zu B2: Die Seite läuft über GitHub Pages (im Repo aktiv). Falls anders gehostet, gelten die Limits
des jeweiligen Anbieters.*

### 6.2 Soll (Enabler für die Top-Features)

- **B5 – Öffnungszeiten im Build vorberechnen.** Node-Schritt mit `opening_hours` (schon Dependency):
  Wochenraster 7 × 96 Viertelstunden (= 84 Byte/POI) + Flags (`24/7`, nachts offen, unparsbar, Feiertagsregel).
  Client prüft „offen um T“ in O(1), statt 2 Mio. Strings zu parsen. Rohstring bleibt für Feiertage/Ausnahmen.
  Nebenprodukt: Liste unparsbarer Werte → OSM-Korrekturen.
- **B6 – Datenformat.** Ohne Einrückung, Koordinaten auf 5 Nachkommastellen (~1 m), kurze Keys. Danach
  räumliche Kacheln statt Verwaltungsregionen (Roadmap: „data tiles“), z. B. FlatGeobuf/PMTiles mit
  HTTP-Range-Requests.
- **B7 – Pipeline robuster.** Statt Overpass (öffentliche, spendenfinanzierte Server, 7 Fallback-Endpunkte)
  Geofabrik-Länderauszüge (`.osm.pbf`) + `osmium tags-filter`. Schneller, reproduzierbar, wöchentliche oder
  tägliche Updates möglich, entlastet die Community-Infrastruktur.
- **B8 – Daten erweitern (gezielt):**
  - Wasser: `man_made=water_tap` + `drinking_water=yes` (z. B. Friedhöfe), `amenity=water_point`,
    `amenity=fountain` + `drinking_water=yes`; `seasonal` auswerten (Winterabschaltung).
  - Rad-Notfall: `amenity=bicycle_repair_station`, `vending=bicycle_tube`, `shop=bicycle`.
  - Tankstellen: Shop vs. reiner Automat (z. B. `automated=yes`) – eine 24-h-Zapfsäule ohne Shop hilft
    Radfahrenden nicht.
  - Nachtsignale: `lit`, `check_date`/`survey:date`.
- **B9 – Analytics datensparsam.** GA durch cookieloses, EU-gehostetes Tool ersetzen (z. B. Plausible,
  Umami, GoatCounter). Häufig ohne Consent-Banner möglich (rechtlich prüfen) → ein Dialog weniger beim
  Erstbesuch, weniger Datenabfluss an Google.

### 6.3 Kann (für die Innovationen)

- **B10 – Mini-API ohne Accounts** (Edge-Funktion + KV/Object Storage): Kurzlinks, Event-Seiten,
  anonyme Bestätigungen („war offen um 02:40“). GPX bleibt standardmäßig lokal – der Server sieht nur, was
  aktiv geteilt wird. OSM-Notes lassen sich auch ohne eigenen Server direkt über die OSM-API anlegen.
- **B11 – Markenschätzung:** Für Ketten ohne `opening_hours` typische Zeiten über Name Suggestion Index /
  Wikidata – im UI immer als „~geschätzt“ markiert.
- **B12 – Wetter entlang der Route:** Open-Meteo-Stundenwerte an den ETA-Punkten (Open-Meteo ist schon in
  der CSP freigegeben).

### 6.4 Langfristig: MapLibre + PMTiles

MapLibre ist für die 3D-Ansicht bereits im Projekt. Eine komplette Migration (Basiskarte + POIs als
Vektorkacheln) würde B1, B6, Dark Mode, Performance bei 2 Mio. Punkten (WebGL) und 2D/3D-Einheitlichkeit
gleichzeitig lösen. Großer Schritt (L) – sinnvoll erst nach B3.

---

## 7. Wettbewerb und Innovation

### 7.1 Vergleich

*Angaben zu anderen Produkten laut Hersteller/Reviews (Stand Dez 2026), nicht selbst getestet.*

| | komoot | Ride with GPS | Route Companion | UltraPace | BikepackPro | **Munchies heute** |
|---|---|---|---|---|---|---|
| Plattform | App + Web | App + Web | iOS/Android | App, offline | iPhone | **Web/PWA** |
| Stopps entlang Route | Liste in Navigation (seit 02/2026) | manuelle Waypoints | ja, Korridor | ja, Roadbook | ja, 30+ Kat. | Korridor-Filter |
| Offen bei Ankunft | nicht gefunden | nicht gefunden | **ja** | **ja** (`~est`) | **ja** | nein |
| Nacht-Fokus | nein | nein | nein | teils | nein | **ja** (statisch) |
| Wetter | – | – | laut Store | – | – | **Regenradar + Zugrichtung** |
| Ohne Installation/Account | nein | nein | nein | nein | nein | **ja** |
| Rückkanal zu OSM | – | – | – | – | – | nein |

**Schluss:** „Offen bei Ankunft“ ist in dieser Nische inzwischen **Standard**. Ohne es verliert Munchies,
mit ihm allein gewinnt es nicht. Der Vorsprung muss aus der Kombination kommen.

### 7.2 Acht Innovationsfelder

**I1 – Nacht-Timeline (Zeitkarte).** Die Route als Zeitstrahl: Sonnenuntergang/-aufgang, Öffnungsfenster
der Stopps als Balken, Lücken rot, Wetterband darunter. Startzeit oder Tempo verschieben → live sehen, welche
Stopps „kippen“. Andere zeigen Listen; eine visuelle Zeitachse dieser Art habe ich bei keinem gefunden.

```
18:00    20:00    22:00 ☾  00:00    02:00    04:00 ☀  06:00
km 0 ─────────────────────────────────────────────── km 300
Essen   ████████  ███       ░         ░        ███████
Wasser  ███████████████  ████              ███████████
               ↑ Rewe bis 22:00    ↑ LÜCKE 01:10–04:20
Regen                        ▒▒▒▒▒ ab ~01:20 (km 240)
```

**I2 – Versorgungs-Coach.** Aus den Lücken konkrete Hinweise ableiten, getrennt nach Bedarf:
„Bei km 205 (Aral, 24 h) Wasser für 63 km auffüllen – nächste sichere Quelle km 268.“

**I3 – Wetter × Ort × Zeit.** Die vorhandene Regen-Engine mit der ETA verknüpfen:
„Regen erreicht dich ca. 01:20 bei km 240 – Unterstand bei km 236.“ Kombination, die sonst niemand hat.

**I4 – Ehrliche Unsicherheit.** Pro Status eine einfache Vertrauensstufe (Alter von `check_date`,
Schätzung vs. Tag, Bestätigungen aus der Community). Darstellung: gefüllt = belastbar, schraffiert =
unsicher. Passt zum eigenen Anspruch „helpful guide, not a guarantee“.

**I5 – Nachtfahrende als Datenquelle.** Ein Tipp: „war offen / war zu / gibt's nicht mehr“. Aggregiert und
als OSM-Note weitergegeben. Nacht-Öffnungszeiten sind in OSM am schlechtesten gepflegt – und genau eure
Nutzer:innen stehen um 3 Uhr davor. Das schafft einen Datenvorsprung **und** gibt der Community etwas zurück.

**I6 – Brevet-/Event-Modus.** Orga teilt einen Link (Route, Startzeit, Kontrollen). Alle stellen ihr eigenes
Tempo ein und bekommen ein persönliches Roadbook. Für Brevets: Kontroll-Zeitfenster nach ACP-Tabelle
automatisch berechnen und gegen Öffnungszeiten prüfen („Kontrolle km 300 schließt 23:40 – letzte offene
Tanke davor bei km 287“). Ohne Account.

**I7 – Low-Tech-Ausgabe.** Druckbarer Oberrohr-/Lenkerzettel (Print-CSS/PDF) und GPX-Waypoints mit ETA im
Namen für Garmin/Wahoo („188 Brunnen ~01:40“). Funktioniert auch, wenn der Akku leer ist.

**I8 – Nacht-UX im Kleinen.** Auto-Dark ab Sonnenuntergang, roter Nachtsicht-Modus, große Touch-Ziele.

**Positionierung:** *komoot plant Wege. Munchies plant die Nacht.*

---

## 8. Fahrplan

| Phase | Dauer | Inhalt | Bezug zur Roadmap |
|---|---|---|---|
| **A – Versprechen einlösen** | 2–4 Wo. | Quick Wins (4.2), „offen jetzt“ in Popup + Marker, Daten minifizieren, B1 Tile-Policy, B9 Analytics | neu |
| **B – Route mit Zeit** | 1–3 Mon. | B3 Modularisierung, B5 Vorberechnung, ETA mit Höhenmetern, Roadbook-Sheet mit Lücken, B8 Wasserdaten, Ortssuche, Deutsch | Phase 3.1 Roadbook, techn. Follow-ups |
| **C – Unverwechselbar** | 3–6 Mon. | I1 Timeline + What-if, I3 Regen × Unterstand, I5 OSM-Rückkanal, I6 Event-Modus, I7 Druck/Geräte-Export | Phase 3.2 OSM-Report, „Later“ |
| **D – Technik-Sprung** | optional | MapLibre + PMTiles, PBF-Pipeline, tägliche Updates | „data tiles“ |

---

## 9. Wie finde ich heraus, was wirklich genutzt wird?

- **Events messen** (mit vorhandenem Analytics, später cookielos): erste Aktion (Standort / Route),
  Filterwechsel, Popup-Öffnungen pro Kategorie, Regenmodus, Teilen, Offline-Speichern. Achtung: Mit Consent
  misst man nur einen Teil der Nutzenden.
- **5–8 Aufgabentests mit Fahrenden:** Mischung aus Brevet, Bikepacking, Nightride; bewusst auch
  FLINTA\*-Fahrende, weil Sicherheitsbedürfnisse nachts anders gewichtet sein können.
  Beispielaufgabe: „Start 18:00, 25 km/h – finde die letzte offene Essensquelle vor km 200.“
  Zeit und Erfolg vor/nach dem Umbau vergleichen.
- **Offene Umfrage im Menü** („Was fehlt dir am meisten?“) statt Fake-Door-Buttons – transparent bleiben.
- **Erfolgskennzahlen:** Anteil Sitzungen mit Route, Wiederkehr in 30 Tagen, Anzahl Bestätigungen (I5),
  geteilte Event-Links.

---

## 10. Annahmen und Grenzen

- Keine Nutzungsdaten verfügbar; Priorisierung beruht auf Code, UI-Durchgang, Datenauswertung,
  Domänenwissen und Recherche.
- Wettbewerbsangaben stammen aus Suchergebnissen (Herstellerseiten, Reviews, App Stores); die Apps wurden
  nicht selbst getestet.
- Aussagen zu Tile-Policy und Consent sind keine Rechtsberatung.

## Quellen

- OSMF Tile Usage Policy: <https://operations.osmfoundation.org/policies/tiles/>
- GitHub Pages Limits: <https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits>
- komoot Neuigkeiten: <https://komoot.com/whats-new>
- Ride with GPS Waypoints: <https://bikerumor.com/ridewithgps-waypoints-cycling-route-map-feature/>
- Route Companion: <https://wiki.openstreetmap.org/wiki/Route_Companion>,
  <https://the5krunner.com/2026/09/26/route-companion-stops-along-route/>
- UltraPace: <https://ultrapace-site.pages.dev/>
- BikepackPro: <https://apps.apple.com/app/id6737000269>
