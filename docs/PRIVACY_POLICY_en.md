# Lemon New Tab Privacy Policy

> Last updated: 2026-12-22

This Privacy Policy applies to the **Lemon New Tab** browser extension, the developer's official hosted Web version (`https://online.lemon.redlnn.top`), and the related public source code repository (collectively, the "**Application**"). If a third party modifies, hosts, or deploys an unofficial Web instance based on the open-source code, that operator is independently responsible for its own data practices and such instances are not covered by this Policy.

This Application is designed to run in a **local-first** manner, and the developer **does not operate a dedicated application backend that collects, stores, or analyzes users' personal data**. Default network behavior differs between the browser extension and the Web version:

- **Browser Extension**: some online features are **enabled by default or available by default**, including search suggestions, Bing daily wallpapers, Jinrishici poetry (enabled by default on first run in Chinese UI; disabled by default in non-Chinese UI), and direct favicon requests to target sites. Other online features (such as Hitokoto, custom online wallpapers, experimental WebDAV sync, or remote images manually inserted into notes) require your own action or configuration.
- **Web Version**: defaults to built-in random animated wallpapers and disables bookmarks, top sites, browser history suggestions, Jinrishici/Hitokoto, automatic remote favicon fetching, WebDAV sync, and legacy browser-sync retirement, while blocking remote image loading and exporting in notes by default. The online feature enabled by default in the Web version is **search suggestions** (fetched via cross-origin JSONP); you can also opt to use **Bing daily wallpapers** (fetched via the stateless Cloudflare Workers metadata proxy `https://bing-proxy.lemon.redlnn.top` and Bing's image CDN) or user-configured **online wallpapers**. In addition, when your browser loads static Web assets, **static site hosting and CDN services** routinely process standard HTTP access logs.

Whether you use the extension or the Web version, the Application does not proactively upload your settings, Quick Links, notes, bookmarks, browsing records, or local media files to developer-operated servers.

Contact email: <lemon@redlnn.top>

## 1. Who We Are

The developer of this Application is the maintainer of this project repository. For the Application's own functionality, data processing is intentionally kept as much as possible within your browser and device.

For the design, provision, and operation of the Application's features, the developer acts as a **data controller** or equivalent personal information handler to the extent the developer actually determines the purposes and means of processing under applicable law.

Browser stores, browser vendors retaining historical sync data, static site hosting and CDN providers, third-party APIs, target websites queried for favicons, any online resources you configure yourself, WebDAV providers you choose, and operators of third-party self-hosted Web instances may each act as **independent controllers/processors** for their own data practices. Those activities are not directly controlled by the developer.

## 2. What This Policy Covers

This Policy covers six categories of processing:

1. **Local application processing**: in the extension, data stored in browser extension local storage, session storage, or IndexedDB; in the Web version, data stored per site origin in IndexedDB, app-specific `localStorage` keys, and prefixed `sessionStorage`, same-origin cross-tab updates via `BroadcastChannel`, and static application assets cached in browser Cache Storage by the same-origin Service Worker (containing no personal user data).
2. **Historical sync data retirement (extension only)**: the extension may read, download, or clear data left in browser sync storage by older versions, but it no longer uploads or applies that data.
3. **User-selected WebDAV sync (extension only)**: only after you configure and enable the experimental WebDAV feature does the extension connect directly to the server you specify.
4. **Third-party service and target-site requests**: requests sent directly from your browser to external APIs, target websites, or user-configured online resources for default or user-enabled online features.
5. **App store distribution (extension only)**: data that browser stores may process for distribution, installation, updates, diagnostics, or analytics.
6. **Static site hosting and CDN delivery (Web version only)**: routine network access metadata automatically processed by static site hosting and CDN services when delivering static pages, scripts, styles, fonts, and assets to your browser.

## 3. What the Application Itself May Process

### 3.1 Data stored locally on your device

Lemon New Tab stores the following data locally on your device (the extension and the Web version keep separate local storage and do not automatically share or migrate data):

- application settings and UI preferences, such as theme, language, layout, search engine configuration, and background / animated wallpaper settings;
- Quick Links, groups, bookmark display settings (extension only), blocked frequently visited sites, and related local state;
- **Notes**: Markdown note titles, body content, pin state, and update timestamps that you create and edit locally;
- tab title, page URL, hostname, and favicon-related cache processed locally to display Quick Links, frequently visited sites, or related site cards (automatic remote favicon caching applies to the extension only);
- search history submitted inside the Application, if that local feature is enabled;
- local wallpaper library (light/dark static image wallpapers, video wallpapers, and rotation settings), cached Bing wallpapers, cached online wallpapers, and related metadata;
- historical sync metadata (such as device name, device identifier, sync timestamps, and sync version numbers) as well as custom search engine lists, settings snapshots, and Quick Links data left by older versions (extension only);
- if you enable WebDAV in the extension: connection address, username, random device identifier and name, sync scope, comparison baseline, task state, and sanitized errors; the WebDAV password is stored only in the current browser profile by default, or only for the current browser session if you choose that mode;
- if you enable client-side encryption in the extension: a non-exportable derived key used for background sync. The independent sync encryption password itself is never uploaded, exported, or logged.

This data is generally stored in your browser environment and is controlled by you or your browser. It is not automatically transmitted to the developer. In the Web version, this data is stored per site origin and synchronized across same-origin tabs via `BroadcastChannel` (including reload broadcasts on reset/full import), without accessing or clearing `localStorage` or `sessionStorage` keys belonging to other apps on the same origin. In secure contexts (HTTPS), production builds of the Web version also register a same-origin Service Worker that caches only static app shell and frontend code assets in browser Cache Storage for faster repeat loads and offline startup, without caching personal user data or third-party API responses.

### 3.2 Data accessed through browser permissions (extension only)

The following browser extension permissions apply **only to the browser extension**; the Web version runs inside the standard browser web sandbox and cannot request or access extension permissions. According to the extension manifest, the extension may access:

- **bookmarks**: to display, search, edit, or open your browser bookmarks;
- **optional history permission**: only after you enable and authorize browser history suggestions, to match browsing records locally by title or URL. This feature is off by default; you can uncheck it or revoke the permission in your browser at any time;
- **topSites / browsing activity related capabilities**: to show frequently visited sites;
- **favicon (Chromium-based browsers)**: to prefer reading site icons already cached locally by the browser, reducing external requests;
- **storage**: to save settings and cache, and to temporarily detect, download, or clear sync data left by older versions;
- **alarms**: to schedule background maintenance and sync tasks in the extension; it does not collect personal data itself;
- **tabs / activeTab / scripting** (depending on browser): to interact with tabs, the new tab page, and related pages;
- **optional host and request-inspection permissions**: when you enable features that need network resources, the browser may request access to specific hosts or arbitrary website resources (`*://*/*`), such as fetching target-site favicons or caching / extracting colors from online wallpapers. Only when you test or use a WebDAV connection does the extension request that server host and the optional `webRequest` permission; the latter is used only to identify and validate WebDAV redirects and does not read response bodies.

These permissions are used to provide local functionality. For example, the extension may read **page titles, page URLs / hostnames, and favicon information** from tabs you visit or currently open in order to display Quick Links, frequently visited sites, or related site cards. Such information is generally processed locally in your browser and does not mean the developer receives that content.

Titles, URLs, visit times, and suggestion results accessed by browser history suggestions stay in the current page's memory. They are not written to extension search history, backups, or sync, and are not uploaded to the developer, search suggestion services, or WebDAV servers. Only preferences such as provider selection and suggestion count may be synced; browser permission must be granted separately on each device.

### 3.3 Device orientation and motion sensors (optional, extension and Web version)

On touch-only devices, only when you explicitly enable the “Wallpaper Parallax” toggle does the Application request or listen to browser device orientation / motion sensor APIs (`DeviceOrientationEvent` and any browser/OS permission prompt). Sensor readings are used strictly in real time in local page memory to compute visual parallax motion; they are **never saved to local storage, backups, or sync, and are never transmitted to any server**. Turning off “Wallpaper Parallax” immediately stops listening.

## 4. What We Do Not Do

Except as otherwise described in this Policy, the developer does **not** proactively collect, sell, rent, or upload the following information to developer-operated application servers:

- your identity information, contact details, or payment information;
- the contents of your bookmarks, browsing history, or search terms;
- the contents of your notes, local images, videos, or files;
- copies of page titles, page URLs, site hostnames, or favicon data from your tabs, except where your browser sends the relevant request directly to a target site or third-party service;
- your settings, Quick Links, notes, or wallpaper files, **except that content you explicitly select in the extension is sent directly to your chosen WebDAV provider when you enable WebDAV sync; it is not sent to the developer's servers**.

If a browser vendor still retains sync data left by an older version, if you access the Web version through static site hosting and CDN infrastructure, or if you use third-party online features, relevant network metadata or content may instead be received and processed independently by the **browser vendor, static hosting and CDN provider, target website, or third-party service provider**.

## 5. Browser Stores, Browser Vendors, and Static Web Hosting Services

### 5.1 Browser app stores and browser vendors (extension only)

The extension is distributed through third-party browser stores. Browser stores, browser vendors, or their infrastructure may independently collect or process:

- account information, installation status, and version information;
- device information, browser type, and operating system information;
- crash reports, download statistics, diagnostics, and usage analytics;
- payment or subscription information, if platform monetization is ever involved.

These activities are not directly controlled by the developer. Please review the relevant platform privacy materials:

- Microsoft: <https://www.microsoft.com/privacy/privacystatement>
- Google: <https://policies.google.com/privacy>
- Mozilla: <https://www.mozilla.org/privacy/>
- Chrome Web Store: <https://chromewebstore.google.com/>
- Microsoft Edge Add-ons: <https://microsoftedge.microsoft.com/addons>
- Firefox Add-ons: <https://addons.mozilla.org/>

### 5.2 Static site hosting and CDN services (Web version only)

When you access the official hosted Web version, the HTML page, scripts, stylesheets, fonts, animated wallpaper assets, and lazy-loaded chunks are delivered to your browser by third-party **static site hosting and CDN services**. During delivery, those hosting and CDN providers may automatically process routine network metadata under their own infrastructure rules, such as:

- your IP address and approximate network region derived from it;
- request timestamps, requested static asset paths, response status codes, and transfer sizes;
- browser and OS information (User-Agent), referrer information, and TLS / security protection signals.

This metadata is used for static content delivery, edge caching, availability monitoring, rate limiting, and abuse/DDoS protection under the hosting and CDN provider's own privacy policy. The official Web version does not include developer-operated analytics trackers or user telemetry endpoints. In addition, in secure contexts (HTTPS), the Web version uses a same-origin Service Worker to cache static page shell and frontend assets locally in browser Cache Storage to reduce repeat origin fetches and support offline startup; this cache stores only same-origin static files and contains no personal user data.

If you access a third-party Web instance deployed independently from the open-source repository, its hosting environment, logging, and any additional scripts are controlled solely by that operator; please review that operator's privacy notice.

## 6. Third-Party Services, Target Sites, and Potential Risks

For online features that are enabled by default, available by default, or manually enabled by you, your browser communicates directly with the following third-party services or target websites. In that case, the recipient can typically receive at least your **IP address, request time, User-Agent, request parameters, and possibly referrer/context information** depending on browser behavior and service configuration. They may also keep logs, apply rate limits, perform fraud prevention, or transfer data across borders under their own rules.

### 6.1 Jinrishici API (extension only)

- Platform availability: **extension only** (quotes/poetry are disabled in the Web version);
- Purpose: fetch Chinese poetry content;
- Endpoint used in the code: `https://v2.jinrishici.com/one.json`
- Default status: in the extension, **enabled by default on first run in Chinese UI; disabled by default on first run in non-Chinese UI**;
- Risk note: the Jinrishici service may receive and process source IP and other network metadata. Its API responses may also include a token associated with the requester (stored locally). The developer does not control its logging, routing, retention, or downstream handling.

### 6.2 Hitokoto API (extension only)

- Platform availability: **extension only** (disabled in the Web version);
- Purpose: fetch quote / sentence content;
- Endpoint used in the code: `https://v1.hitokoto.cn`
- Risk note: the Hitokoto service may process request metadata for traffic control, statistics, abuse prevention, or operations. Such processing is independently determined by that service.

### 6.3 Search Suggestion APIs (extension and Web version)

- Bing suggestions: `https://api.bing.com/`
- Baidu suggestions: `https://suggestion.baidu.com/`
- Google suggestions: `https://suggestqueries.google.com/`

Purpose: return suggested search queries while you type.

Risk and implementation notes:

- the “Search engine suggestions” provider is **enabled by default or available by default** in both the extension and the Web version;
- when “Search engine suggestions” is enabled, your original search input is sent directly to the corresponding search service; local suggestions (in-app search history, Quick Links matching, calculator, URL detection, and optional browser history suggestions in the extension) do not send browsing records or local results to these services. You can disable “Search engine suggestions” separately in settings while keeping local suggestions;
- **Web version JSONP note**: in the extension, suggestions are fetched via `fetch`; in the **Web version**, due to browser cross-origin restrictions, suggestions are requested via cross-origin **JSONP** by dynamically inserting `<script>` tags targeting the endpoints above (with `referrerPolicy="no-referrer"`). Because JSONP loads and executes scripts returned by the selected search provider in the page context, and may be subject to browser third-party cookie policies, requests may carry existing browser state for those search domains. If you prefer to avoid this mechanism, you can disable “Search engine suggestions” at any time;
- those providers may log search keywords, IP addresses, browser/device data, and request logs;
- using Google, Bing, or other global services may involve **cross-border data transfers**;
- **Bing-specific note**: in mainland China network environments, `www.bing.com` or related Bing services may be redirected to or associated with `cn.bing.com` or other China-related service endpoints depending on regional policies, network conditions, or provider configuration. As a result, the actual processing location, applicable law, and service operator may vary.

### 6.4 Bing Wallpaper API (extension and Web version)

- Platform availability: **both the extension and the Web version**;
- Default status: **enabled by default in the extension** (default wallpaper mode is Bing daily wallpaper); **off by default in the Web version** (which defaults to built-in random animated wallpapers) and requested only when you select or preview Bing daily wallpaper;
- Purpose: fetch daily wallpaper metadata and images (cached locally in IndexedDB);
- Endpoints used in the code:
  - **Extension**: `https://www.bing.com/HPImageArchive.aspx?...` and the resulting Bing image URLs (`https://www.bing.com/th?...`);
  - **Web version**: due to browser cross-origin restrictions, wallpaper metadata is requested through a stateless Cloudflare Workers proxy operated for the official Web version (`https://bing-proxy.lemon.redlnn.top`, passing only a language-derived market code `mkt`, storing no personal user data, and edge-caching public metadata for ~30 minutes), while wallpaper images themselves are fetched directly from `https://www.bing.com/th?...`.

Risk notes:

- your browser sends requests directly to Bing for wallpaper image files (and, in the extension, for wallpaper metadata); when you use Bing wallpapers in the Web version, your browser also sends metadata requests to the Cloudflare Workers proxy (`bing-proxy.lemon.redlnn.top`);
- those requests may expose your IP address, request time, browser/device characteristics, and language/market parameters; while the proxy itself does not persist personal user data, Cloudflare edge infrastructure and Bing may still process routine HTTP metadata, caches, and logs under their own rules, which the developer cannot control at the infrastructure level;
- depending on region, Bing or related CDN routing, edge nodes, redirect behavior, and processing location may differ and may involve processing inside or outside mainland China.

### 6.5 Direct Target-Site Favicon Lookups (extension only)

- Platform availability: **extension only** (automatic remote favicon fetching and probing are completely disabled in the Web version, which uses only bundled icons, user-uploaded local images, or text/initial/default icons);
- How it works: Lemon New Tab does **not** use a centralized third-party favicon proxy or aggregation API. In the extension, icons are resolved first from bundled assets or Chromium's native local favicon cache (`/_favicon/`). When automatic lookup is needed, your browser sends **direct requests to the target website's origin** (for sites in your Quick Links, custom search engines, or frequently visited sites) for common icon paths (such as `/favicon.ico`), or reads `<link rel="icon">` declarations from the page `<head>` if host permission is granted;
- Risk note: direct favicon requests expose routine HTTP metadata (such as IP address, User-Agent, request time, and applicable cookies) directly to that target website. You can reduce such requests by uploading local icons, disabling icon cache, or using text/initial fallbacks.

### 6.6 User-Configured Online Wallpaper / Media URLs and Remote Images in Notes

- **Custom online wallpapers** (extension and Web version): allow you to configure any online image or API URL. Once configured and active, your browser sends requests directly to that site. In the Web version, online wallpaper caching and Monet color extraction require the target server to allow cross-origin access (CORS).
- **Remote images in notes**: in the **extension**, if you insert an external image URL in Markdown notes, your browser requests that URL directly from its host. In the **Web version**, to preserve local boundaries, the note editor and image export block non-local / non-inline remote image URLs by default and display alternative text or a placeholder instead.
- Risk note: the developer cannot review or control the privacy practices, security, legality, logging behavior, cross-border transfers, or downstream uses of external sites you configure. Only use providers you trust.

### 6.7 User-Selected WebDAV Sync (Experimental, extension only)

- Platform availability: **extension only** (not available in the Web version);
- Default: **off**. The extension connects only after you provide a server address, username, and password and confirm setup;
- Purpose: two-way synchronization between your devices of selected settings, Quick Links, **notes**, custom search engines, UI preferences, and optionally hidden sites, online wallpaper addresses, user-selected icons, and your **local static image wallpaper library (including rotation settings)**;
- Never uploaded: WebDAV passwords, independent sync encryption passwords, browser permissions, browser bookmarks, browser history and its suggestion results, video wallpapers, Bing/online wallpaper caches, favicon caches, object URLs, or retired browser-sync data;
- Provider-visible data: even with client-side encryption, a WebDAV provider can generally see your account, connection IP, request time, directory existence, file counts, and transfer sizes;
- Encryption boundary: client-side encryption is off by default. If enabled when the vault is created, selected content is encrypted before upload using your independent password. The encryption mode and password cannot be changed after creation, and the developer cannot recover a forgotten password;
- HTTP risk: HTTPS is required by default. Only LAN addresses may use HTTP after explicit acknowledgement; public HTTP is unsupported. LAN HTTP can still expose credentials and unencrypted content to others on the same network. Client content encryption does not protect the WebDAV login or all network metadata;
- Third-party responsibility: the server is controlled by you or your provider. The developer cannot guarantee its security, availability, data location, logs, backups, deletion propagation, or legal compliance. Prefer HTTPS, an app-specific password, and a provider you trust.

## 7. Purposes of Processing

The Application, browser vendors, static site hosting and CDN services, or third parties may process data for purposes such as:

- providing core new tab / start page functionality (including search, Quick Links, notes, wallpapers, and themes);
- storing your local preferences, notes, media files, and caches, and keeping state consistent across same-origin tabs;
- detecting, downloading, or clearing browser sync data left by older versions (extension only);
- synchronizing selected data to your configured WebDAV server, with conflict detection, version retention, integrity checks, orphaned resource cleanup, and optional client-side encryption (extension only);
- providing search suggestions, wallpapers, poetry, quotes, and site icons;
- delivering static Web assets and maintaining service stability, rate limiting, abuse prevention, security, and troubleshooting.

## 8. Lawful Bases for Processing

Where the GDPR or similar laws apply, the developer relies, within the scope actually controlled by the developer, on the following lawful bases.

### 8.1 Necessity for providing the requested service

Processing necessary for core local functionality—such as saving settings and notes, reading local application state, rendering the page layout and background you selected, displaying bookmarks or frequently visited sites in the extension, and loading static Web assets while synchronizing same-origin tabs in the Web version—is treated as necessary to provide the functionality you requested.

### 8.2 Consent

For online features that cause your browser to send requests to third parties or external websites—including the extension's default or available-by-default search suggestions, Bing daily wallpapers, Chinese-UI Jinrishici content, and direct target-site favicon lookups, as well as the Web version's default JSONP search suggestions—the Application treats those requests as based on your **consent**. You may withdraw that consent by disabling the relevant feature, switching to a non-network alternative (such as local/animated/solid wallpapers or turning off search engine suggestions), blocking the relevant domains, clearing related cache or site data, uninstalling the extension, or ceasing use of the Web version.

Requests triggered when you opt into Bing daily wallpapers in the Web version (including fetching metadata from `bing-proxy.lemon.redlnn.top` and images from Bing), as well as online wallpaper URLs, media URLs, external image links in notes, or other custom online resources that you configure, are also treated as based on your affirmative choice and consent.

Experimental WebDAV synchronization in the extension, local credential storage, and uploading selected content are likewise based on your affirmative choice and consent. You can stop future processing by turning sync off and clearing the local connection. To remove data already held by the provider, use the extension's remote data cleanup/deletion controls or the provider's own tools.

### 8.3 Legitimate interests

To the extent applicable to the developer, static hosting and CDN providers, or third-party service providers, access logging, rate limiting, security protection, troubleshooting, abuse detection, integrity protection, and compatibility improvements may be based on legitimate interests. However, this lawful basis **does not replace consent** where consent is required for default third-party network requests.

### 8.4 Legal obligation

Processing may also occur where necessary to comply with legal obligations, lawful requests, regulatory requirements, or mandatory disclosures.

## 9. Data Retention

### 9.1 Local data

Data stored locally by the Application is generally retained until one of the following happens:

- you manually delete it through in-app settings (such as “Clear data”), browser settings, or developer tools;
- you uninstall the extension (extension only);
- you clear browser site data, extension storage, or local cache;
- the browser removes it under private/incognito session closure, storage quota limits, or automatic site-storage eviction policies (which especially apply to the Web version).

When you use the in-app “Clear data” action in the Web version, Lemon New Tab removes only its own IndexedDB stores, app-specific `localStorage` keys, and prefixed `sessionStorage` keys, and does not wipe unrelated apps' storage on the same origin. Static app shell and asset entries stored in browser Cache Storage by the Web Service Worker contain no personal data and can also be removed at any time via your browser's site-data or cache settings.

### 9.2 Historical browser sync data (extension only)

The current version no longer provides browser account sync. Data left by older versions may still be retained under the browser vendor's sync policies. The extension temporarily provides detection, download, and cleanup controls, but cannot guarantee when deletion propagates across devices. You can also use your browser account or sync-data management controls.

### 9.3 WebDAV synchronization data (extension only)

WebDAV history keeps at most 10 normal versions and cleans up non-current, non-previous revisions whose server modification time is over 180 days. Deletion tombstones are retained for up to 180 days. Uploaded binary assets such as wallpapers are stored under independent asset paths, and unreferenced orphaned resources can be removed via automatic maintenance or cloud-data management controls (such as cleaning up orphaned resources or removing remote wallpapers). Turning sync off keeps remote data by default. When clearing cloud data, the extension only attempts to remove content inside an extension-owned vault carrying a valid ownership marker (and lets you choose whether to keep or also delete the sync directory); on failure, local connection information is retained so you can retry. Provider backups, trash, logs, or replicas may remain under the provider's own policy, and the extension cannot guarantee immediate or complete erasure.

### 9.4 Third-party, target-site, and static hosting / CDN logs

For Jinrishici, Hitokoto, Bing, Cloudflare Workers / static site hosting and CDN services, Google, Baidu, and any target sites or custom online resources you use, retention periods for logs, caches, and access records are determined by those providers. The developer usually does not know the exact retention period and cannot delete those records on their behalf.

## 10. Cookies and Similar Technologies

The Application itself does not set first-party cookies on developer-operated application servers to identify or track you, and the Web version does not include third-party analytics scripts or tracking pixels. The Web version uses same-origin browser storage and caching technologies (`IndexedDB`, limited app-specific `localStorage` keys, prefixed `sessionStorage`, `BroadcastChannel`, and a same-origin Service Worker / `Cache Storage` strictly for static app assets) solely for local functionality such as settings, notes, offline startup, and caches.

However, **third-party services, static hosting and CDN platforms, target websites, and browser platforms** may use cookies, browser cache, Local Storage, IndexedDB, ETags, log identifiers, device identifiers, or similar technologies in scenarios such as:

- search suggestion services identifying sessions, routing regions, rate limiting, or abuse prevention (including under browser third-party cookie rules during Web version JSONP requests);
- Bing, Google, Baidu, or other platforms returning region-specific content based on network environment or prior state;
- Jinrishici or other third-party APIs returning or recording tokens, cache keys, or request identifiers;
- target websites contacted directly for favicons or remote images in the extension;
- static site hosting and CDN security checks, WAF / anti-bot mechanisms, or edge routing;
- browser stores or browser vendors supporting login, installation, analytics, updates, or security verification.

Those cookies or similar technologies are controlled by the relevant third party, not directly by the developer. You can usually manage them through browser settings, content blocking rules, site permissions, private browsing, sign-out actions, or by disabling the relevant feature.

## 11. Cross-Border Data Transfers

The developer does not currently operate a dedicated application backend that centrally receives your personal data. However, when you load static Web assets or use third-party online features, your requests may be sent outside your country/region, or may be processed inside one jurisdiction and then further transferred by the provider.

The following scenarios may therefore involve cross-border transfer risks:

- accessing the official Web version via globally distributed static site hosting and CDN nodes;
- using Google search suggestions;
- using Bing global services or related CDNs / edge nodes (search suggestions, Bing wallpapers, and the Cloudflare Workers metadata proxy `bing-proxy.lemon.redlnn.top` used for Bing wallpapers in the Web version);
- direct target-site favicon lookups (extension) or user-configured online wallpapers, media, or API endpoints hosted abroad;
- using a WebDAV provider located abroad or relying on cross-border infrastructure (extension);
- browser vendors processing account sync data left by older versions (extension).

Different jurisdictions provide different levels of personal data protection. Transfer mechanisms that may be used by relevant providers can include, without limitation, Standard Contractual Clauses (SCCs), intra-group transfer rules, statutory certification or assessment mechanisms, data localization arrangements, regional traffic routing, or direct cross-border requests initiated on the basis of your consent. Because the developer does not control those third-party infrastructures, the developer cannot guarantee that any particular mechanism applies to every service or every region.

For third-party request features that are enabled by default or available by default, you may stop future cross-border transfers by disabling the relevant feature, blocking the relevant domains, using a non-network alternative, uninstalling the extension, or ceasing use of the Web version.

## 12. Your Rights

Depending on applicable law, including the GDPR, China's PIPL, and the CCPA/CPRA, you may have rights such as:

- the right to know;
- the right to access;
- the right to correct;
- the right to delete;
- the right to restrict processing;
- the right to object;
- the right to data portability, where applicable and technically feasible;
- the right to withdraw consent for consent-based processing;
- the right to complain to a supervisory authority or regulator.

### 12.1 How to exercise your rights

For processing actually within the developer's control, you may exercise your rights by:

1. sending a request to **<lemon@redlnn.top>**;
2. using the subject line **Privacy Request**;
3. stating the type of request involved, such as access, correction, deletion, withdrawal of consent, restriction, objection, or complaint, and identifying whether you use the extension or Web version, your browser, application version, and relevant feature module if known;
4. providing only the minimum information needed to locate the issue, and not sending unnecessary sensitive information;
5. contacting the relevant browser vendor, static hosting / CDN provider, or third-party service provider directly where the requested data is controlled by them rather than by the developer.

The developer will make reasonable efforts to respond within the period required by applicable law. If the developer cannot verify the request, cannot access the relevant data, or the data is entirely controlled by a third party, the developer will explain that limitation.

### 12.2 For this Application specifically

For this Application specifically:

- because the developer generally **does not hold a server-side copy of your settings, notes, or media content**, practical control over most data remains with you, your browser vendor, or the relevant third-party service;
- you can export or import local backups in JSON format, and exercise much of your control through the in-app “Clear data” option, clearing browser site data or extension storage, disabling online features, deleting local wallpapers, notes, and search history, uninstalling the extension (extension only), or ceasing use of the Web version;
- for extension WebDAV data, you can change sync scope, export a local backup, keep remote data and disconnect, clean up orphaned resources or remove remote wallpapers, or clear extension-owned remote data after typed confirmation (with an option to keep or remove the sync directory); contact the provider directly for its separate backups or logs;
- if you have questions about matters within the developer's controllable scope, contact <lemon@redlnn.top>.

## 13. Children

This Application is not specifically directed to children. If you are considered a minor under the law of your jurisdiction, use online features only under guidance from a parent or guardian.

If you believe a third-party service has processed a child's personal information without proper authorization, please contact that third-party provider directly. You may also contact the developer for matters within the developer's actual control.

## 14. Compliance Statement

This Privacy Policy is intended to describe, in a clear and understandable manner, the boundaries of data collection, storage, transfer, and processing relevant to this Application (both the extension and the official Web version) in light of **the GDPR, the Personal Information Protection Law of the People's Republic of China (PIPL), and U.S. state privacy laws such as the California CCPA/CPRA**.

Because this Application relies on browser platforms, static site hosting and CDN services, and third-party APIs, the exact legal obligations, processing locations, and retention periods may vary depending on your location, the browser vendor's policies, third-party infrastructure, and future product changes.

References in this Policy to concepts such as "consent", "legitimate interests", and "data controller / processor" should be interpreted within the limits of applicable law and actual factual control. If mandatory law requires a different result, the applicable law will prevail.

## 15. Recommended Third-Party Policies

You should also review the following third-party privacy materials:

- Microsoft Privacy Statement: <https://www.microsoft.com/privacy/privacystatement>
- Google Privacy Policy: <https://policies.google.com/privacy>
- Mozilla Privacy Policy: <https://www.mozilla.org/privacy/>
- Baidu Privacy Platform: <https://privacy.baidu.com/policy>
- Jinrishici documentation: <https://www.jinrishici.com/doc/>
- Hitokoto Developer Center: <https://developer.hitokoto.cn/>

If a third-party service, target website, or static hosting/CDN provider does not publish a complete privacy policy, you should assume that accessing or enabling it may still expose basic network metadata to that provider and evaluate the related risks yourself.

## 16. Updates to This Policy

If the Application's features, distribution modes, permissions, dependencies, or legal requirements change, the developer may update this Privacy Policy. Updated versions may be published in the project repository, the official Web version, or relevant release channels.
