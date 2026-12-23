# Content Security Policy — Runbook

## Aktueller Status

**Enforcement aktiv** (`Content-Security-Policy`).  
`Content-Security-Policy-Report-Only` läuft mit der gleichen Policy parallel weiter (Übergangszeit, erkennt neue Verstöße ohne zusätzliches Risiko).

## Quellen und Direktiven

| Quelle | Direktive | Grund |
|---|---|---|
| Eigene Skripte (CRA-Build via nginx) | `script-src 'self'` | SPA-Chunk aus `/build/static/js/` |
| Eigene Styles | `style-src 'self'` | CSS aus `/build/static/css/` |
| Google Fonts CSS | `style-src https://fonts.googleapis.com` | `@import` in `App.css` / `index.css` |
| Google Fonts Dateien | `font-src https://fonts.gstatic.com` | Von Fonts-CSS nachgeladen |
| Font Awesome CSS + Webfonts | `style-src https://cdnjs.cloudflare.com`, `font-src https://cdnjs.cloudflare.com` | `@import` in `index.css` |
| Bilder (jede Herkunft) | `img-src 'self' https:` | `branding.logoUrl`, `seo.ogImage` und Content-Bilder akzeptieren im Code jede `http(s)`-URL (`resolveAssetUrl`, kein Host-Filter) — eine Allowlist (z. B. nur Unsplash + `'self'`) würde ein von einem Operator gesetztes Logo/OG-Bild von einem anderen Host stillschweigend unsichtbar machen. Bilder können keinen Code ausführen, daher vertretbar. |
| API-Requests | `connect-src 'self'` | `REACT_APP_BACKEND_URL` = `/api` (nginx-Proxy) |
| Admin Live-Preview (`<iframe src="/">`) | `frame-src 'self'`, `frame-ancestors 'self'` | Gleiche Herkunft, kein Cross-Origin-Frame |
| Inline `style={…}` Attribute (42 Stellen) | `style-src-attr 'unsafe-inline'` | React-Komponenten; Schritt-für-Schritt ablösbar durch CSS-Klassen (s.u.) |
| Formulare | `form-action 'self'` | Kein Cross-Origin-Submit |
| Objekte / Plugins | `object-src 'none'` | Kein Flash, kein PDF-Plugin |
| Base-Tag | `base-uri 'self'` | Verhindert Base-Tag-Injektion |
| Alles Weitere | `default-src 'none'` | Allowlist-Prinzip |

**Warum `INLINE_RUNTIME_CHUNK=false`?**  
CRA bettet den Webpack-Runtime-Chunk standardmäßig als Inline-Skript in `index.html` ein.  
Das würde `'unsafe-inline'` in `script-src` erfordern. Mit `INLINE_RUNTIME_CHUNK=false` wird das Runtime-Chunk als separates JS ausgeliefert und ist durch `'self'` abgedeckt.

## Neue Quelle freigeben

1. Prüfen, ob die Quelle wirklich nötig ist (Hosting selbst, CDN-Pfad etc.).
2. Direktive in `frontend/nginx.conf` ergänzen (Variable `$csp`).
3. Playwright-Tests `frontend/e2e/csp.spec.ts` und `csp-admin.spec.ts` lokal durchlaufen und prüfen, dass kein Verstoß auftritt.
4. PR öffnen, CI abwarten, Reviewer-Freigabe einholen.
5. Im Staging-Log (`/api/csp-report`) kontrollieren, dass keine unerwarteten Verstöße mehr ankommen.

## Report-Endpunkt

`POST /api/csp-report` — öffentlich, durch den bestehenden `RateLimitFilter` erfasst.  
Logs: `WARN de.creativespace.backend.csp.CspReportController — CSP violation [<IP>]: <Body>`  
Keine Persistenz von Nutzerdaten; Body ist auf 400 Zeichen gekürzt und von Steuerzeichen bereinigt (Log-Forging-Schutz).

## `style-src-attr 'unsafe-inline'` ablösen

42 Stellen mit `style={…}` in 16 Dateien. Schritt für Schritt durch CSS-Klassen oder CSS-Custom-Properties (z. B. `--dynamic-bg`) ersetzen. Nach jeder Runde `style-src-attr` entfernen und CI-Test durchlaufen.  
Vollständige Ablösung ist kein Blocking-Criterium für Enforcement, da `style-src-attr` nur Inline-Style-Attribute betrifft, nicht Stylesheet-Elemente.

## Enforcement

Umgesetzt in allen sechs `add_header`-Stellen in `frontend/nginx.conf`: jede sendet jetzt `Content-Security-Policy` (blockierend) **und** `Content-Security-Policy-Report-Only` (gleiche Policy, parallel) — kein separates Staging mit echtem Traffic vorhanden; Verifikation lief über `frontend/e2e/csp.spec.ts` (Startseite, Blog, Kontakt, Admin-Login, Hell/Dunkel) **und** `csp-admin.spec.ts` (eingeloggt Branding/SEO/Live-Vorschau samt der Vorschau-iframe selbst — die ungeloggte `/admin`-Variante leitet sofort auf `/admin/login` um und hatte diese Screens vorher nie geprüft). Nicht geprüft: die übrigen Admin-Screens (Dashboard, Medienbibliothek, Content-/Settings-Editor, Nutzerverwaltung, Audit-Log, Kontakt-Posteingang, das alte BlogManager-Admin) — `media-src`/`object-src` bleiben `'none'`, und im gesamten Frontend existiert kein `<video>`/`<audio>`/`<embed>`/`<object>`/`<iframe>`-Tag außer der bereits geprüften Vorschau, also nichts, das diese Direktiven dort verletzen könnte; ein unerwarteter img/font/style-Host auf einem der ungeprüften Screens bliebe aber unentdeckt.  
img-src ist dabei bewusst `'self' https:` statt einer Host-Allowlist geworden (Begründung: Tabelle oben) — das war vorher als offene Frage markiert. Geprüft: kein `data:`/`blob:`-Bild existiert im Code (kein lokal importiertes Bild-Asset, kein `createObjectURL`/`readAsDataURL` für Vorschauen — Uploads warten auf die Server-Antwort und zeigen dann die echte `/api/public/assets/…`-URL), daher keine dieser Schemata in der Policy nötig.

Danach weiter beobachten (Logs von `/api/csp-report`); bei unerwarteten Verstößen sofort Rollback (s. u.).

## Rollback

In allen sechs Stellen in `nginx.conf` die `Content-Security-Policy`-Zeile löschen (die `Content-Security-Policy-Report-Only`-Zeile bleibt unverändert stehen).  
Kein Datenverlust, kein Downtime-Risiko.

## Verwandte Dokumente

- [url-safety.md](url-safety.md) — Stored-XSS-Absicherung (Issue #83), die erste Verteidigungslinie
- Issue #84 (GitHub) — vollständige Anforderungen, Akzeptanzkriterien, Enforcement-Checkliste
