# Runbook: URL-Sicherheit der gespeicherten Inhalte (Stored XSS)

Die Website schreibt Werte aus den Settings und den Übersetzungen in `href`, `src` und CSS `url()`. Ein dort gespeicherter
`javascript:`-Link lief beim Klick im Ursprung der Website; ein `"` und `)` in einer Hintergrund-URL ließ den Browser eine
zweite, vom Angreifer gewählte Adresse laden. Dieses Runbook beschreibt die Regeln, die das verhindern, und den Umgang mit
Werten, die schon vor den Regeln gespeichert wurden.

## Was erlaubt ist

| Verwendung | Felder (Beispiele) | Erlaubt |
|---|---|---|
| **Link** | `href`, `link`, `url` | relativ (`/impressum`, `seite`), `#anker`, `http`, `https`, `mailto`, `tel` |
| **Bild** | `src`, `image`, `bg`, `logoUrl`, `faviconUrl`, `ogImage` | relativ, `http`, `https` |

Alles andere ist verboten: `javascript:`, `data:`, `vbscript:`, `file:`, `blob:` und jedes weitere Schema; dazu Steuerzeichen,
Backslash, unsichtbare Zeichen (der Browser ignoriert einen Tab in `java<TAB>script:` und führt das Skript trotzdem aus, darum
wird so ein Wert nicht „gesäubert“, sondern abgelehnt) und Adressen über 2048 Zeichen. Ein leerer Wert ist erlaubt: die Website
zeigt dann nichts an.

Ob ein Wert eine URL ist, entscheidet der **Feldname** (die Inhalte sind freies JSON). Bei einer Übersetzung ist das letzte
Segment des Schlüssels das Feld (`content.hero.buttons.primary.href`). Freitext (Titel, Absätze) ist keine URL und wird nicht
geprüft; React maskiert ihn beim Rendern.

## Wo es greift

1. **Frontend, beim Rendern** (`frontend/src/utils/safeUrl.ts`): jede URL aus den Inhalten läuft durch `safeHref`, `safeMediaSrc`,
   `safeCssUrl` oder `safeMailto`. Ein unerlaubter Wert ergibt einen Link ohne `href` bzw. ein Bild ohne `src`. Das gilt für die
   Website, die Live-Vorschau im Admin-Bereich und für Werte aus Übersetzungen. `frontend/src/utils/urlSinks.test.ts` lässt den
   Build scheitern, wenn eine Komponente eine URL ungeprüft in `href`, `src`, CSS oder eine Weiterleitung setzt.
2. **Backend, beim Schreiben** (`common/UrlSafety`): `PUT /api/admin/settings/{key}`, die Sammel-Aktualisierung, `POST
   /{key}/draft`, `POST /{key}/publish` (ein Entwurf kann älter sein als die Prüfung) und `POST /api/admin/translations` (auch die
   automatische Übersetzung) antworten mit **400** und speichern nichts:

   ```
   Ungültige URL in 'content.hero.buttons' bei /primary/href: das Schema 'javascript:' ist hier nicht erlaubt (erlaubt: http, https, mailto, tel oder ein relativer Link)
   ```

   `bei /primary/href` ist der JSON-Pointer in den gespeicherten Wert.
3. **Bericht über Bestandswerte** (`settings/UrlSafetyAudit`): siehe unten. Es wird nichts gelöscht oder umgeschrieben.

## Bestandswerte finden

Werte, die vor diesen Regeln gespeichert wurden, bleiben in der Datenbank. Die Website lässt sie beim Rendern aus; wo sie
stehen, zeigt der Bericht (Admin-Token wie im Runbook `pages-cutover.md`):

```bash
curl -s "$BASE/api/admin/settings/url-audit" -H "Authorization: Bearer $TOKEN" | jq '.data[]'
```

Jeder Eintrag hat `source` (`SETTING` oder `TRANSLATION`), `key`, `langCode` (nur bei Übersetzungen), `pointer`, `context`
(`LINK` oder `MEDIA`), `reason` und einen gekürzten, druckbaren `value`. Ein Entwurf steht unter `<key>.draft`. Beim Start
schreibt das Backend, wenn es Funde gibt, eine Warnung ins Log (höchstens 50 Zeilen, dazu die Gesamtzahl).

**Beheben:** den Wert im Admin-Bereich korrigieren (Inhalte bzw. Übersetzungen) oder per `PUT` mit einer erlaubten Adresse
ersetzen. Ein Wert, den ein Redakteur bewusst braucht (z. B. ein `ftp:`-Link), ist mit diesen Regeln nicht speicherbar: auf
`https` ausweichen. Eine Datenbank-Bereinigung per SQL ist nicht vorgesehen; vor einem solchen Eingriff gilt das Backup aus
`docs/DATABASE.md`.

## Nicht Teil dieser Änderung

- **Die neue Seiten-API** (`/api/pages`, Issue #34a): ihre Section-Inhalte werden noch nicht gegen diese Regeln geprüft, solange
  sie nicht auf `dev` ist. Folge-Schritt: dieselbe Prüfung in `PageService.validated` bzw. im `SectionSchemaValidator`, und
  jede neue Section-Komponente im Frontend nutzt die Helfer (der Test `urlSinks.test.ts` erzwingt das).
- **Rich Text mit HTML** gibt es heute nicht. Kommt es mit den Section-Typen aus #35–#40, braucht es eine eigene
  Bereinigung (Allowlist für Tags und Attribute); Text wird bis dahin nur maskiert ausgegeben.
- **Content-Security-Policy:** der nginx des Frontends setzt keine. Eine CSP wäre eine zusätzliche Verteidigungslinie, ist aber
  ein eigener, auf Schriftarten, CDN-Bilder und Inline-Styles abzustimmender Schritt.
- **Uploads:** SVG ist als Upload bereits ausgeschlossen (`AssetsService`: nur `.png`, `.jpg`, `.jpeg`, `.gif`, `.webp`, `.ico`).
