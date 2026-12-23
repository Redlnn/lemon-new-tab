# Lemon New Tab Privacy Policy

> Last updated: 2026-12-23

This Privacy Policy applies to the **Lemon New Tab** browser extension, the official hosted Web version (`https://online.lemon.redlnn.top`), and the public source repository (collectively, the "**Application**"). Unofficial instances modified or hosted by third parties are operated independently and are not covered by this Policy.

The Application is **local-first** and **does not operate a backend service to collect, store, or analyze personal data**. It does not proactively upload your settings, Quick Links, notes, bookmarks, browsing history, or local media files to developer servers. Default network behavior differs by edition:

- **Extension**: search suggestions, Bing daily wallpapers, Jinrishici poetry (on by default on first run in Chinese UI), and direct target-site favicon lookups are enabled or available by default; Hitokoto, custom online wallpapers, experimental WebDAV sync, and remote images in notes require your opt-in or configuration.
- **Web Version**: defaults to built-in animated wallpapers, with search suggestions (via JSONP) as the only default online feature; Bing daily wallpapers and custom online wallpapers are opt-in. Due to browser sandbox limits, bookmarks, top sites, browser history suggestions, Jinrishici/Hitokoto, automatic remote favicons, and WebDAV sync are unavailable, and remote image loading/export in notes is blocked by default.

Contact email: <lemon@redlnn.top>

## 1. Data Control and Responsibility

The repository maintainer develops the Application and acts as data controller only to the extent of deciding the Application's own functionality. Browser stores, browser vendors, static hosting/CDN providers, third-party APIs, target websites, and any WebDAV provider you choose act independently and are outside the developer's control.

## 2. Scope of Processing

1. **Local storage and caching**: settings, user data, and static asset caches kept locally in your browser.
2. **Legacy sync retirement (extension only)**: temporary detection, export, or removal of old browser sync data; no longer uploaded or applied.
3. **WebDAV sync (extension only)**: connects directly to your chosen server only after you configure and enable it.
4. **Third-party and target-site requests**: direct browser requests made by default or user-enabled online features.
5. **Store and static hosting delivery**: routine network metadata handled by browser stores (extension) or static hosting/CDN infrastructure (Web version).

## 3. Local Data Handled by the Application

### 3.1 Local storage

The extension and Web version keep separate local storage and do not share data automatically. Locally stored data includes:

- settings and UI preferences (theme, language, layout, search engines, wallpaper and animated wallpaper options);
- Quick Links, groups, bookmark display settings (extension only), blocked top sites, and related state;
- **Notes**: Markdown titles, body content, pin state, and timestamps;
- tab titles, URLs, hostnames, and icon caches used to render links and cards (automatic remote favicon caching is extension-only);
- in-app search history, if enabled;
- local wallpaper library (light/dark static images, video wallpapers, rotation settings), cached Bing/online wallpapers, and metadata;
- legacy sync metadata and snapshots left by older versions (extension only);
- when WebDAV sync is enabled (extension only): server URL, username, random device ID/name, sync scope, baseline, task state, sanitized errors, and the password stored in the current profile or session; if client-side encryption is enabled, a non-exportable derived key is stored locally (the encryption password itself is never uploaded, exported, or logged).

In the Web version, data is stored per origin in IndexedDB, app-specific `localStorage` keys, and prefixed `sessionStorage`, synchronized across same-origin tabs via `BroadcastChannel`, without reading or clearing other apps' keys on the same origin. Over HTTPS, production Web builds register a same-origin Service Worker that caches only allowlisted build assets (app shell and frontend code) in Cache Storage for offline startup, never personal data or third-party responses.

### 3.2 Browser permissions (extension only)

The Web version has no extension permissions. The extension may use:

- **bookmarks**: display, search, edit, and organize browser bookmarks;
- **optional history permission**: off by default; only after you enable browser history suggestions and grant permission does it match browsing records locally by title or URL. Records and results remain in page memory only and are never written to search history, backups, or sync, nor uploaded anywhere (only provider preferences sync; permission must be granted per device);
- **topSites / browsingActivity**: show frequently visited sites;
- **favicon (Chromium)**: prefer the browser's local favicon cache;
- **storage / alarms / tabs / activeTab / scripting**: local persistence, background sync scheduling, and tab interactions;
- **optional host and `webRequest` permissions**: fetch target-site favicons, cache/extract colors from online wallpapers, or connect to your WebDAV server and validate redirects (`webRequest` never reads response bodies).

### 3.3 Device orientation and motion sensors (optional)

On touch-only devices, `DeviceOrientationEvent` is requested or listened to only when you enable “Wallpaper Parallax”. Readings are used solely in real time in memory for parallax motion—never stored, synced, or transmitted—and stop immediately when the toggle is turned off.

## 4. What We Do Not Do

The developer does **not** proactively collect, sell, rent, or upload to developer-operated servers:

- identity, contact, or payment details;
- bookmarks, browsing history, search queries, note contents, or local media files;
- copies of tab titles, URLs, or favicons (aside from direct browser requests to target sites or third-party services);
- settings, Quick Links, or wallpapers (when WebDAV sync is enabled in the extension, selected items go directly to your chosen server).

## 5. Platform and Hosting Infrastructure

### 5.1 Browser stores and vendors (extension only)

Chrome Web Store, Microsoft Edge Add-ons, and Firefox Add-ons may independently process account, installation, version, device/OS, crash, and analytics data under their own policies:

- Microsoft: <https://www.microsoft.com/privacy/privacystatement>
- Google: <https://policies.google.com/privacy>
- Mozilla: <https://www.mozilla.org/privacy/>

### 5.2 Static hosting and CDN (Web version only)

When loading the official Web version, static hosting and CDN providers automatically process standard access metadata (IP address and approximate region, request time and path, status code, transfer size, User-Agent, Referrer, and security signals) for content delivery, caching, rate limiting, and abuse protection. The official Web version includes no analytics trackers or telemetry endpoints.

## 6. Third-Party Services, Target Sites, and Risks

When online features run, your browser contacts the corresponding service directly, exposing routine network metadata (such as IP address, timestamp, User-Agent, and request parameters), which those providers handle under their own logging, rate-limiting, and transfer rules.

### 6.1 Jinrishici API (extension only)

- Endpoint: `https://v2.jinrishici.com/one.json`
- Default: on for first run in Chinese UI; off in non-Chinese UI.
- Note: the API may issue a requester token stored locally and process access logs under its own rules.

### 6.2 Hitokoto API (extension only)

- Endpoint: `https://v1.hitokoto.cn`
- Note: requested only if manually selected; metadata is handled independently by Hitokoto.

### 6.3 Search Suggestion APIs (extension and Web version)

- Endpoints: `https://api.bing.com/`, `https://suggestion.baidu.com/`, `https://suggestqueries.google.com/`
- Default: enabled or available by default; “Search engine suggestions” can be disabled separately while keeping local suggestions (in-app search history, Quick Links, calculator, URL detection, and optional extension browser history).
- Note: raw search input is sent directly to the chosen provider and may be logged or transferred across borders. In mainland China, `www.bing.com` may redirect to `cn.bing.com`.
- **Web JSONP note**: due to cross-origin restrictions, the Web version fetches suggestions via dynamic `<script>` JSONP (`referrerPolicy="no-referrer"`). The browser executes the returned script response and requests may be subject to third-party cookie rules; disable this provider at any time if you prefer to avoid it.

### 6.4 Bing Daily Wallpapers (extension and Web version)

- Default: on in the extension; off in the Web version (requested only when selected or previewed).
- Endpoints:
  - **Extension**: directly requests `https://www.bing.com/HPImageArchive.aspx?...` and `https://www.bing.com/th?...`;
  - **Web version**: due to CORS limits, metadata is fetched via the stateless Cloudflare Workers proxy `https://bing-proxy.lemon.redlnn.top` (passing only a language market code `mkt`, storing no personal data, edge-cached ~30 minutes), while image files load directly from `https://www.bing.com/th?...`.
- Note: Cloudflare edge nodes and Bing process routine network metadata and routing under their own policies, which may involve cross-border transfers.

### 6.5 Direct Target-Site Favicons (extension only)

The Application does not use a centralized third-party favicon proxy. The extension prefers bundled icons and Chromium's local cache (`/_favicon/`); otherwise your browser requests common icon paths or (with host permission) `<link rel="icon">` directly from the target website, exposing standard HTTP metadata to that site. You can reduce such requests by uploading local icons, disabling icon caching, or using text icons.

### 6.6 Custom Online Wallpapers and Remote Images in Notes

- **Custom online wallpapers**: your browser requests your configured URL directly; in the Web version, caching and Monet color extraction require CORS support on the target host.
- **Remote images in notes**: the extension loads external image URLs you insert directly; the Web version blocks non-local/non-inline remote images by default and displays placeholder text.
- The developer cannot review or control external sites you configure; use only trusted sources.

### 6.7 Experimental WebDAV Sync (extension only)

- Off by default; connects only after you enter server details and confirm.
- Syncable items: settings, Quick Links, notes, custom search engines, UI preferences, and optionally hidden sites, online wallpaper URL, user icons, and your local static image wallpaper library.
- Never uploaded: WebDAV password, sync encryption password, browser permissions, bookmarks, browsing history, video wallpapers, Bing/online wallpaper caches, favicon caches, object URLs, or legacy sync data.
- Security boundaries: even with client-side encryption enabled (off by default; irreversible once created, and forgotten passwords cannot be recovered), your provider can still see your account, IP, timestamps, directories, file counts, and sizes. Public servers require HTTPS; LAN HTTP is allowed only after explicit acknowledgement and can still expose credentials and unencrypted metadata on the local network. Prefer HTTPS, app-specific passwords, and trusted providers.

## 7. Purposes and Lawful Bases

Under laws such as the GDPR, PIPL, and CCPA/CPRA, processing relies on:

- **Necessity for the requested service**: local storage of settings, notes, and caches; bookmark/top-site display in the extension; static asset delivery and same-origin tab sync in the Web version.
- **Consent**: features that contact external services (default search suggestions; extension-default Bing wallpapers, Chinese-UI Jinrishici, and direct favicon lookups; and opt-in Web Bing wallpapers, custom online wallpapers, external images, and WebDAV sync). You may withdraw consent anytime by disabling features, blocking domains, clearing data, uninstalling the extension, or ceasing use of the Web version.
- **Legitimate interests and legal obligations**: routine infrastructure logging, rate limiting, and abuse/security protection (without replacing consent where required for default third-party requests), plus compliance with mandatory law.

## 8. Data Retention

- **Local data**: kept until you use in-app “Clear data”, clear browser site/extension storage, uninstall the extension, or the browser evicts data under private-mode or quota policies. In the Web version, “Clear data” removes only Lemon New Tab's own storage and Cache Storage without affecting other same-origin apps.
- **Legacy browser sync data (extension only)**: no longer written; old data remains under vendor policy until removed via the extension's cleanup controls or browser sync settings.
- **WebDAV sync data (extension only)**: keeps up to 10 normal history versions, prunes revisions and tombstones older than 180 days, and supports orphaned asset cleanup. Turning sync off keeps remote data by default; clearing remote data only targets extension-owned vaults (with an option to keep or remove the directory). Provider backups or trash must be managed with the provider directly.
- **Third-party and hosting logs**: governed by each provider's own retention policy; the developer cannot access or erase them.

## 9. Cookies and Similar Technologies

The Application sets no tracking cookies and the Web version includes no analytics scripts, using only local browser storage and a same-origin Service Worker cache for core features. Third-party search providers, Bing, Jinrishici, target sites, CDNs, and browser stores may independently use cookies, caches, ETags, or security tokens (including under third-party cookie rules for Web JSONP requests), manageable via browser settings or by disabling the feature.

## 10. Cross-Border Transfers

Accessing official Web CDN nodes or using Google, Bing (including the Web Cloudflare Workers proxy), overseas target sites, custom URLs, overseas WebDAV servers, or legacy browser sync may involve cross-border transfers governed by those providers' own mechanisms. You can stop future transfers by disabling the relevant feature or ceasing use.

## 11. Your Rights and Contact

Under applicable law, you may have rights to know, access, correct, delete, restrict or object to processing, data portability, withdraw consent, and complain to a regulator.

Because the developer does not hold server-side copies of your local data, most actions can be exercised directly on your device: JSON export/import, in-app “Clear data”, disabling online features, managing or clearing your WebDAV vault, clearing browser storage, uninstalling the extension, or stopping use of the Web version.

For requests within the developer's control or questions about this Policy, email **<lemon@redlnn.top>** with subject `Privacy Request`, briefly noting the request type, edition (extension/Web), browser, and app version without unnecessary sensitive details. For data held by third parties or browser vendors, contact them directly.

## 12. Children

This Application is not directed to children. Minors should use online features under parent or guardian guidance.

## 13. Third-Party Privacy Policies

- Microsoft: <https://www.microsoft.com/privacy/privacystatement>
- Google: <https://policies.google.com/privacy>
- Mozilla: <https://www.mozilla.org/privacy/>
- Baidu: <https://privacy.baidu.com/policy>
- Jinrishici: <https://www.jinrishici.com/doc/>
- Hitokoto: <https://developer.hitokoto.cn/>

## 14. Updates to This Policy

This Policy may be updated as features, permissions, dependencies, or legal requirements change, with updated versions published in the repository, official Web version, or release channels. Where mandatory law conflicts with this Policy, applicable law prevails.
