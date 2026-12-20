# Lemon New Tab Terms of Service

> Last updated: 2026-12-21

These Terms of Service ("**Terms**") apply to the official distributed builds of the **Lemon New Tab** browser extension, the developer's official hosted Web version (`https://online.lemon.redlnn.top`), and official distribution channels (collectively, the "**Service**").

By installing, accessing, or using the Service, you acknowledge that you have read, understood, and agreed to be bound by these Terms and the related Privacy Policy. If you do not agree, do not install, access, or use the Service. Copying, modifying, redistributing, or self-hosting source code from the public repository is governed by the open-source license described in Sections 3 and 9. Unofficial instances modified or hosted by third parties are not operated, controlled, or endorsed by the developer.

Contact email: <lemon@redlnn.top>

## 1. Service Description

Lemon New Tab is a **local-first** new tab and start page application available in two official forms:

- **Browser Extension**: provides page customization, Quick Links, bookmark display, frequently visited sites display, search, Markdown notes, local/animated/Bing/online wallpapers, poetry/quote display, local JSON backup, and experimental WebDAV sync. To support site display features, the extension may locally read or process **page titles, page URLs / hostnames, and favicon information** from tabs you visit, and may temporarily access sync data retained by browser vendors from older versions so that you can download or clear it.
- **Web Version**: a client-side static web application accessed directly in a modern browser without installing an extension or granting extension permissions. Due to browser sandbox and cross-origin limitations, bookmarks, frequently visited sites, browser history suggestions, Jinrishici/Hitokoto, automatic remote favicon lookups, WebDAV sync, and legacy browser-sync retirement are unavailable in the Web version. Core features—including custom Quick Links, Markdown notes (with remote image loading and export blocked by default), local and animated wallpapers, Bing daily wallpapers (off by default; when selected, loaded via the official Cloudflare Workers metadata proxy `https://bing-proxy.lemon.redlnn.top` and Bing's image CDN), online wallpapers, local JSON backup, search, and search suggestions—remain available. The Web version and the extension keep separate local storage and do not automatically share data.

Some features depend on browser platform capabilities, static site hosting and CDN / edge infrastructure, target websites, or third-party services, including without limitation search suggestions, Bing wallpapers (directly from Bing in the extension, and via the Cloudflare Workers metadata proxy `bing-proxy.lemon.redlnn.top` plus Bing's image CDN in the Web version), Jinrishici and Hitokoto (extension only), direct target-site favicon lookups (extension only), online resources configured by you, and a WebDAV provider you affirmatively choose in the extension. Those external services, edge infrastructures, or target websites are not fully controlled by the developer and do not constitute services guaranteed for uninterrupted availability under these Terms.

## 2. Eligibility and Acceptance

You represent and warrant that:

- you have the legal capacity required to enter into and comply with these Terms under applicable law;
- if you are a minor under the laws of your jurisdiction, you are using the Service under the guidance or with the consent of a parent or guardian;
- you will use the Service only in a lawful and proper manner consistent with these Terms.

## 3. License and Scope of Use

Subject to your compliance with these Terms, you may install, access, and use the developer's official distributed extension builds and official hosted Web version for personal, educational, testing, or other lawful purposes. The developer reserves the right to modify, restrict, or discontinue official release channels or the official hosted Web service under Section 12.

The project's source code is made available under the open-source license included in the repository (**AGPL-3.0**). These Terms govern only **your access to and use of the official extension builds, the official hosted Web version, and related online features**. They do not replace, limit, or diminish your rights under the open-source license to copy, modify, redistribute, or self-host the source code, nor do they impose further restrictions prohibited by that license. If these Terms conflict with the open-source license within its scope, the open-source license controls.

## 4. Your Responsibilities

You agree not to:

- use the Service in violation of applicable law, regulation, regulatory requirements, or third-party platform rules;
- use the Service to commit infringement, fraud, harassment, malicious code distribution, security circumvention, or other unlawful conduct;
- interfere with, disrupt, overload, or bypass the normal operation of browser platforms, static site hosting and CDN infrastructure, third-party services, or Service functionality;
- call third-party APIs or request official Web version resources in an automated, excessive, abnormal, or large-scale manner beyond reasonable use limits;
- use the Service to access, collect, store, or distribute content that you do not have the right to handle;
- connect the extension to a WebDAV account, directory, or server that you are not authorized to use, or use sync to store unlawful, infringing, or malicious content;
- remove, obscure, or alter copyright notices, trademarks, attribution notices, or disclaimer language required by law or by the applicable open-source license.

## 5. Third-Party Services, Target Sites, and External Content

The Service may connect to, rely on, or display third-party services, target websites, and external content, including without limitation:

- static site hosting and CDN services delivering static assets for the Web version;
- Baidu, Bing, or Google search suggestions;
- Bing wallpaper services (including the Cloudflare Workers metadata proxy `bing-proxy.lemon.redlnn.top` used in the Web version and Bing image delivery);
- the Jinrishici API and the Hitokoto API (extension only);
- target servers of websites you add or visit (for direct favicon lookups or externally linked images in the extension);
- online images, videos, APIs, or other network resources configured by you;
- a WebDAV server or storage provider selected, configured, or operated by you (extension only);
- historical sync data retained by browser vendors, and their distribution, diagnostic, or app store services (extension only);
- unofficial instances self-hosted or modified by third parties from the open-source repository (not operated, controlled, or endorsed by the developer).

The developer does **not** own, control, or guarantee the availability, stability, accuracy, security, legality, continuity, or compliance of any such third-party services, target sites, or unofficial instances. Your access to and use of such third-party services may also be subject to their own terms, privacy policies, and other rules.

## 6. Default Online Features, Platform Differences, and User Choice

You understand and agree that default online behavior and local boundaries differ by platform:

- **Browser Extension**: search suggestions, Bing daily wallpapers, Jinrishici content on first run in Chinese UI, and direct target-site favicon lookups are **enabled by default or available by default** (Lemon New Tab does not use a centralized third-party favicon proxy service). Hitokoto, online wallpapers, custom media URLs, and the experimental two-way WebDAV sync (off by default) require your own activation or configuration. Legacy browser-account cloud sync is no longer supported; the extension only provides temporary controls to detect, download, or clear old cloud data. To display Quick Links, frequently visited sites, or site cards, the extension may locally access tab titles, page URLs / hostnames, and favicon information.
- **Web Version**: defaults to built-in local random animated wallpapers and disables Jinrishici/Hitokoto, automatic remote favicon lookups, bookmarks, frequently visited sites, browser history suggestions, and WebDAV sync, while blocking remote image loading and export in notes by default. **Search suggestions** are enabled by default in the Web version and, due to cross-origin restrictions, are requested via dynamically inserted `<script>` **JSONP** requests to the selected search provider. You may also opt to use **Bing daily wallpapers** (fetching metadata via the official Cloudflare Workers proxy `https://bing-proxy.lemon.redlnn.top` and loading images from `https://www.bing.com`) or user-configured **online wallpapers** (with caching and Monet color extraction subject to the target server's CORS policy).

In the extension, WebDAV sync sends content you select (which may include settings, Quick Links, notes, custom search engines, UI preferences, and optionally your local static wallpaper library, hidden sites, online wallpaper URL, and user-selected icons) directly to the server you specify. You are responsible for confirming that you are authorized to use that server and for evaluating the provider's terms, privacy practices, data location, capacity, backups, deletion behavior, and security. HTTPS should be used by default. Public HTTP is unsupported; only LAN HTTP may be used after explicit acknowledgement. With LAN HTTP, credentials, unencrypted content, and network metadata may still be intercepted. Client-side encryption does not protect the WebDAV login and cannot recover a forgotten independent sync encryption password.

You may decide whether to continue using such online features through in-app settings, browser permission settings, network blocking rules, clearing site data, uninstalling the extension, or ceasing use of the Web version. Disabling or blocking them may affect feature availability or user experience.

## 7. Data and Privacy

In the extension, browser history suggestions are off by default and require you to enable them and grant the optional `history` permission. They match browsing records locally by title or URL. History data and suggestion results stay in the current page's memory, are not written to extension search history, backups, or sync, and are not uploaded to the developer, search suggestion services, or WebDAV servers. You can uncheck this provider or revoke permission. Provider selection and suggestion count may be synced, but permission must be granted separately on each device. In the Web version, browser history suggestions are unavailable, and local search history only stores queries you actively submit inside the app in site local storage. In both the extension and the Web version, if “Search engine suggestions” is enabled, your original search input is sent directly to the selected search service; you can disable this provider separately at any time.

Notes you create are stored locally in your browser and are transmitted remotely only in the extension if you affirmatively enable WebDAV sync with the notes scope enabled.

Your use of the Service is also governed by the Privacy Policy. If these Terms and the Privacy Policy differ in interpretation regarding data processing, lawful bases, user rights, or cross-border transfers, they should be interpreted consistently where possible; if a conflict remains, the Privacy Policy will control for data protection matters.

## 8. Intellectual Property

Except as otherwise provided by the applicable open-source license, all rights in the Service name, branding, interface design, documentation, release materials, and other legally protected elements remain reserved by the developer or the relevant rights holder.

These Terms do not transfer to you any trademark rights, trade names, domain names, interface design rights, or any other rights not expressly granted.

Some third-party code, assets, and brand identifiers in the repository are subject to their own licenses or rights notices. See [third-party notices](../THIRD_PARTY_NOTICES.md) for details. Those notices do not replace applicable original license, copyright, or trademark notices.

## 9. Open-Source License

The repository is currently licensed under the **AGPL-3.0 License**. Use, copying, modification, redistribution, and network deployment of source code, documentation, and other covered materials must comply with the applicable license text.

In particular, under **Section 13 of AGPL-3.0 (Remote Network Interaction)**, if you modify the Program and operate a publicly accessible Web version or network service interacting with users remotely, you must prominently offer all users interacting with it remotely an opportunity to receive the Corresponding Source in accordance with the license.

For clarity:

- the **open-source license (AGPL-3.0)** governs your rights and obligations when copying, modifying, redistributing, or self-hosting the source code and covered materials;
- these **Terms of Service** govern your access to and use of the developer's official extension builds, official hosted Web version, online features, and related service behavior.

## 10. Disclaimer

To the maximum extent permitted by applicable law:

1. the Service and related content are provided on an "**as is**" and "**as available**" basis;
2. the developer does not guarantee uninterrupted operation, error-free performance, or compatibility with all browser versions, static hosting/CDN environments, or third-party services;
3. the developer does not guarantee that any third-party API, JSONP search suggestion response, online resource, search result, wallpaper, poem, quote, or site icon will always be available, accurate, complete, or secure;
4. the developer does not guarantee that the Service is fit for your particular purpose or that data loss, automatic browser site-storage eviction, configuration conflicts, CORS or third-party restrictions, API changes, regional blocking, or compatibility issues will not occur;
5. you are responsible for regularly backing up important configuration, notes, files, and other data (for example, via the built-in local JSON export) and for deciding whether to enable online features;
6. experimental WebDAV sync in the extension may pause because of server incompatibility, concurrent writes, quotas, network failure, exposed credentials, a forgotten encryption password, remote deletion, or version corruption. The developer does not guarantee continuous compatibility with any third-party WebDAV service or that provider backups or trash are erased immediately by an extension cleanup or deletion request;
7. the developer is not responsible for any unofficial Web instance or extension build modified, hosted, or distributed by third parties.

## 11. Limitation of Liability

To the maximum extent permitted by applicable law, the developer will not be liable for any direct, indirect, incidental, special, punitive, or consequential damages arising out of or related to:

- your use of or inability to use the Service;
- any outage, rate limiting, regional unavailability, or change in static site hosting and CDN services;
- any unavailability, modification, rate limiting, suspension, redirection, CORS restriction, abnormal JSONP response, error, or shutdown of third-party services or target websites;
- issues caused by browsers, operating systems, private browsing modes, browser site-storage eviction policies, network conditions, regional restrictions, app store policies, or historical sync-data handling;
- issues caused by your WebDAV provider, HTTP transport, account credentials, quotas, server compatibility, backups, orphaned resource cleanup, or propagation of remote deletion;
- data loss, configuration or note corruption, business interruption, device issues, lost profits, or lost opportunities;
- unauthorized access, malware, attacks, user misconfiguration, unofficial third-party instances, or other third-party causes.

If applicable law does not allow certain exclusions or limitations, the above limitations apply only to the maximum extent permitted by law.

## 12. Changes, Suspension, and Termination

The developer may, without prior notice and at any time:

- modify, limit, suspend, remove, or terminate all or part of the extension or official Web version functionality;
- change supported browser versions, feature scope, default settings, static hosting and CDN arrangements, third-party dependencies, or distribution channels;
- update these Terms, the Privacy Policy, or other related notices.

Your continued use of the Service after an update will generally be treated as acceptance of the updated Terms.

## 13. Violations

If the developer reasonably believes that you have violated these Terms, applicable law, or third-party platform rules, the developer may take measures within the developer's actual control, including without limitation:

- issuing warnings or requesting that you stop the relevant conduct;
- removing, restricting, or adjusting relevant functionality, or applying rate limiting or access controls on official Web version hosting infrastructure;
- cooperating with app stores, static hosting and CDN providers, browser platforms, or relevant third parties;
- preserving or disclosing information where legally required or reasonably necessary.

## 14. Governing Law and Disputes

These Terms will be governed by the laws applicable through the developer's jurisdiction and any mandatory conflict-of-law rules, provided that mandatory consumer protection, privacy, or other laws in your own jurisdiction will prevail where they apply and require a higher standard.

In the event of a dispute, the parties should first attempt to resolve it in good faith. You may first contact the developer at <lemon@redlnn.top>.

## 15. Severability

If any provision of these Terms is held invalid, unlawful, or unenforceable, the remaining provisions will remain in full force and effect to the extent permitted by law.

## 16. Entire Agreement

To the extent applicable, these Terms, the Privacy Policy, the open-source license text, and any applicable distribution channel requirements constitute the entire agreement between you and the developer regarding use of the Service.
