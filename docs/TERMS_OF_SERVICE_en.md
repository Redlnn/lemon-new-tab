# Lemon New Tab Terms of Service

> Last updated: 2026-12-23

These Terms of Service ("**Terms**") apply to the official builds of the **Lemon New Tab** browser extension, the official hosted Web version (`https://online.lemon.redlnn.top`), and official distribution channels (collectively, the "**Service**"). By installing, accessing, or using the Service, you agree to these Terms and the [Privacy Policy](PRIVACY_POLICY_en.md); if you do not agree, do not use the Service.

Unofficial instances modified or hosted by third parties are not operated, controlled, or endorsed by the developer. Copying, modifying, redistributing, or self-hosting source code is governed by the open-source license in Section 8.

Contact email: <lemon@redlnn.top>

## 1. Service Description

Lemon New Tab is a local-first new tab and start page application offered in two official editions (with separate local storage that does not sync automatically between them):

- **Extension**: page customization, Quick Links, bookmarks and top sites, search, Markdown notes, local/animated/Bing/online wallpapers, poetry/quotes, local JSON backup, legacy browser-sync cleanup, and experimental WebDAV sync.
- **Web Version**: a client-side static web app requiring no installation, keeping core features such as Quick Links, Markdown notes, local/animated/Bing/online wallpapers, JSON backup, and search. Due to web sandbox limits, bookmarks, top sites, browser history suggestions, Jinrishici/Hitokoto, automatic remote favicons, WebDAV sync, and legacy sync cleanup are unavailable.

Certain online features depend on browser platforms, static hosting/CDNs, target websites, or third-party APIs whose continuous availability is not guaranteed by the developer.

## 2. Eligibility

You confirm that you have the legal capacity to comply with these Terms (or, if a minor, are using the Service under parent or guardian guidance/consent) and will use the Service only for lawful purposes.

## 3. Scope of Use and Responsibilities

Subject to these Terms, you may use the official extension builds and official Web version for personal, educational, testing, or other lawful purposes. You agree not to:

- violate applicable law, regulations, or third-party platform rules;
- engage in infringement, fraud, malware distribution, or security circumvention;
- disrupt, overload, or bypass browser platforms, static hosting/CDN infrastructure, third-party services, or the Service;
- abuse third-party APIs or official Web resources through automated, excessive, or abnormal traffic;
- connect to an unauthorized WebDAV account or server, or use sync to store unlawful, infringing, or malicious content;
- remove or alter copyright, trademark, attribution, or disclaimer notices required by law or open-source licenses.

## 4. Third-Party Services and External Content

The Service may connect to or rely on:

- static site hosting and CDN services for the official Web version;
- Baidu, Bing, and Google search suggestions;
- Bing wallpaper services (via the Cloudflare Workers metadata proxy `bing-proxy.lemon.redlnn.top` and Bing image CDN in the Web version);
- Jinrishici and Hitokoto APIs (extension only);
- target websites you add or visit (for direct favicon lookups or externally linked images in the extension);
- online wallpaper/media URLs you configure and WebDAV servers you choose (extension only);
- browser stores and browser vendors' distribution or legacy sync services (extension only).

The developer does not own, control, or guarantee the availability, accuracy, security, or compliance of any external service or unofficial instance. Their own terms and privacy policies apply when you use them.

## 5. Default Online Features and User Choice

- **Extension**: search suggestions, Bing daily wallpapers, Chinese-UI first-run Jinrishici poetry, and direct target-site favicon lookups are enabled or available by default; Hitokoto, custom online wallpapers, optional browser history suggestions, and experimental WebDAV sync require your activation or setup.
- **Web Version**: defaults to local animated wallpapers and blocks remote images in notes by default; search suggestions (requested via JSONP due to CORS limits) are the only default online feature, while Bing daily wallpapers and custom online wallpapers (requiring target-host CORS for caching or Monet colors) are opt-in.
- **WebDAV sync risks (extension only)**: you are responsible for verifying authorization to use your chosen server and evaluating its terms, privacy, capacity, backups, and security. Public servers require HTTPS; LAN HTTP is permitted only after explicit acknowledgement and can still expose credentials and unencrypted data on the local network. Client-side encryption does not protect login credentials and cannot recover a forgotten password.

You may disable online features anytime via in-app settings, browser permissions, clearing site data, uninstalling the extension, or ceasing use of the Web version.

## 6. Data and Privacy

Data handling, extension permissions, browser history suggestion boundaries, note storage, and user rights are detailed in the [Privacy Policy](PRIVACY_POLICY_en.md). If these Terms conflict with the Privacy Policy on data protection matters, the Privacy Policy controls.

## 7. Intellectual Property

Except as provided by the applicable open-source license, all rights in the Service's name, branding, interface design, and documentation remain reserved by the developer or relevant rights holders. No rights not expressly granted are transferred. Third-party code, assets, and brand marks are governed by their own licenses or notices; see [third-party notices](../THIRD_PARTY_NOTICES.md).

## 8. Open-Source License

This repository is licensed under **AGPL-3.0**. These Terms govern only your use of the official extension builds and official hosted Web version and do not limit or replace your rights under AGPL-3.0 to copy, modify, redistribute, or self-host the source code. Within its scope, **AGPL-3.0** controls in any conflict.

Under **Section 13 of AGPL-3.0 (Remote Network Interaction)**, if you modify the code and operate a publicly accessible Web or network service, you must prominently offer all remote users access to the Corresponding Source as required by the license.

## 9. Disclaimer

To the maximum extent permitted by applicable law:

1. the Service is provided "**as is**" and "**as available**", with no guarantee of uninterrupted or error-free operation or compatibility with all browsers, hosting setups, or third-party APIs;
2. the developer does not guarantee the availability, accuracy, or security of third-party APIs, JSONP responses, search results, wallpapers, poetry, quotes, or favicons;
3. the developer does not guarantee against data loss, browser site-storage eviction, configuration conflicts, CORS restrictions, or regional blocking; back up important data regularly via local JSON export;
4. experimental WebDAV sync may pause due to server incompatibility, concurrent writes, quotas, network errors, forgotten encryption passwords, or corrupted remote revisions, and the developer cannot guarantee immediate removal from provider backups or trash;
5. the developer bears no responsibility for unofficial instances modified, hosted, or distributed by third parties.

## 10. Limitation of Liability

To the maximum extent permitted by applicable law, the developer is not liable for any direct, indirect, incidental, special, or consequential damages arising from use or inability to use the Service, hosting/CDN or third-party outages or changes, browser storage eviction policies, WebDAV providers or network transport, loss or corruption of data or notes, attacks, user misconfiguration, or unofficial third-party instances. Where mandatory law disallows full exclusion, liability is limited to the maximum extent permitted.

## 11. Changes, Suspension, and Enforcement

The developer may modify, suspend, or discontinue all or part of the extension or official Web version, supported browsers, hosting setup, dependencies, or these Terms at any time. Continued use after an update constitutes acceptance.

If you violate these Terms, applicable law, or third-party rules, the developer may issue warnings, restrict features, apply infrastructure rate limiting or access controls, cooperate with platforms, or disclose information where legally required.

## 12. Governing Law, Disputes, and General

These Terms are governed by the laws applicable in the developer's jurisdiction, without displacing mandatory consumer or data protection laws in your jurisdiction that provide stronger rights. Please contact <lemon@redlnn.top> first to resolve disputes in good faith.

If any provision is found unenforceable, the remaining provisions stay in effect. Together with the [Privacy Policy](PRIVACY_POLICY_en.md), open-source license, and distribution channel terms, these Terms form the entire agreement regarding the Service.
