[![lemon-new-tab](https://socialify.git.ci/redlnn/lemon-new-tab/image?custom_description=A+simple+local+new+tab+extension&description=1&font=Jost&language=1&logo=https%3A%2F%2Fraw.githubusercontent.com%2FRedlnn%2Flemon-new-tab%2Frefs%2Fheads%2Fmaster%2Fassets%2Ficon.svg&owner=1&pattern=Circuit+Board&stargazers=1&theme=Auto)](https://lemon.redlnn.top)

<div align="center">

[Simplified Chinese](README.md) | English\
[Terms of Service](docs/TERMS_OF_SERVICE_en.md) | [Privacy Policy](docs/PRIVACY_POLICY_en.md) |
[BiliBili](https://www.bilibili.com/video/BV1iEx46KE8M)

</div>

## Installation

The extension is now available on
[Chrome Web Store](https://chromewebstore.google.com/detail/bhbpmpflnpnkjanfgbjjhldccbckjohb),
[Microsoft Edge Add-Ons](https://microsoftedge.microsoft.com/addons/detail/keikkgfgidagjlicckkangkfgnbdjdnh), and
[Firefox Browser Add-Ons](https://addons.mozilla.org/firefox/addon/lemon-new-tab/).
You can also try the [Web edition](https://online.lemon.redlnn.top) directly in your browser.

> You can also clone this repo and build it manually.

## Features

Make every new tab feel fast, effortless, and enjoyable.

Lemon New Tab is a local-first, open-source browser extension with no additional account required. Your core settings and personalized content stay in your browser, giving you fast loading, a clean interface, and no distracting news feed or ads.

**🔍 Flexible Search**\
&emsp;&ensp;Use Bing, Google, Baidu, DuckDuckGo, Yandex, and other search engines. Search suggestions, search history, and custom search engines help you quickly find what you need using a familiar workflow.

**🧭 Quick Links**\
&emsp;&ensp;Automatically display your most-visited sites, or add, pin, and rearrange your own links. Organize them into groups, browse with pages or scrolling, and switch to Dock or Launchpad layouts to keep favorite sites within easy reach.

**🔖 Browser Bookmarks**\
&emsp;&ensp;Search, open, edit, delete, and rearrange your browser bookmarks without leaving the new tab page.

**🖼️ Rich Wallpaper Options**\
&emsp;&ensp;Use Bing's daily image, an online image API, or local images and videos as your wallpaper. Extensive customization options help bring your background to life.

**🎨 Highly Customizable**\
&emsp;&ensp;A wide range of options lets you customize the layout, theme colors, and the position and appearance of individual components. Dynamic theme colors can even be extracted from your wallpaper to create a naturally coordinated page.

**🕒 Useful Without Distractions**\
&emsp;&ensp;Display the time, date, seconds, and lunar calendar. Enjoy a daily poem, motivational quote, or your own custom text, with one-click copying whenever you want to save it.

**⚡ Fast and Easy to Use**\
&emsp;&ensp;Continuously optimized for faster loading and lower resource usage, with responsive layouts and independent controls for performance and visual effects.

**🔄 Easy Backup**\
&emsp;&ensp;Import or export extension settings to back up your current data or move it to another device.

**⚛️ Built for Trust**\
&emsp;&ensp;Lemon New Tab is [open-sourced](#license) under the AGPL-3.0 license and does not actively collect or send private data. It supports Chrome, Edge, and Firefox, providing a consistent experience across browsers.

> [!NOTE]\
> Contributions via PRs are welcome. Issues may not always be implemented.

## Changelog

[English](./docs/CHANGELOG_en.md) | [Chinese](./docs/CHANGELOG.md)

## Browser Compatibility

|                 Browser                  | Supported |              Notes               |
| :--------------------------------------: | :-------: | :------------------------------: |
|                  Chrome                  |    ✅     |       Chrome 125 and above       |
|                   Edge                   |    ✅     |        Edge 125 and above        |
|                 Firefox                  |    ✅     |      Firefox 147 and above       |
|          Safari (Web edition)            |    ✅     |       Safari 18 and above        |
|              Firefox Mobile              |    ❌     | Unable to replace native new tab |
|               Edge Mobile                |    ❌     | Unable to replace native new tab |
| Other Chromium-based<br/>Mobile Browsers |    ❓     |             untested             |

> Lemon Start Page adapts to both landscape and portrait modes,
> but has not been tested or published on mobile browsers, so compatibility is not guaranteed.

## Preview

<details>
<summary>Click to expand screenshots</summary>

![Standard homepage](./preview/1.webp)\
![Solid-color background homepage](./preview/2.webp)\
![Homepage with Dock and large clock](./preview/3.webp)\
![Launchpad](./preview/4.webp)\
![Search page](./preview/5.webp)\
![Settings page](./preview/6.webp)

</details>

### Comparison with Lime Start Page

> [!NOTE]\
> This extension imitates parts of Lime Start Page's appearance and was developed for personal needs. Many features are missing; PRs are welcome, though issues may not always be implemented.

| Feature                      | Lemon New Tab |    Lime Start Page    |
| :--------------------------- | :-----------: | :-------------------: |
| Most-visited sites           |      ✅       |          ❌           |
| Search browser bookmarks     |      ✅       |          ❌           |
| Custom wallpaper             |      ✅       |          ✅           |
| Dynamic theme colors (Monet) |      ✅       |          ❌           |
| Dark mode                    |      ✅       |          ✅           |
| Video wallpaper              |      ✅       |          ✅           |
| Quotes                       |      ✅       |          ✅           |
| Custom quick links           |      ✅       | ✅ (account required) |
| Custom search engines        |      ✅       | ✅ (account required) |
| Notes                        |      ✅       |          ✅           |
| Weather                      |      ❌       |          ✅           |
| Personal project promotion   |      ❌       |          ✅           |

## Why this extension?

<details>
<summary>There are several reasons (rambling ahead):</summary>
<br />

1. Chrome's new tab page loses its search bar and wallpaper when the default search engine is not Google.
2. With Bing as the default search engine, Chrome's new tab page becomes the Bing homepage, like Edge's, with unwanted buttons and news. The search bar and quick links are also positioned too high for my taste.
3. I like the look of Lime Start Page, but it is a webpage that makes an HTTP request whenever it opens. It is more accurately a navigation page than a start page, and I don't understand why it needs to be hosted on a server.
4. Lime is not a native browser extension and cannot show frequently visited sites, which I prefer to open directly.
5. Lime puts quick links on a secondary page. I prefer to open favorite sites directly from the new tab; opening the secondary page by default hides the search bar.
6. Lime is not open source and is difficult to customize, so I decided to create something similar for my own needs.
7. I don't understand why adding quick links or search engines to a new tab page should require an account.

</details>

## Development

This project is built with Vue 3 (TypeScript) + Element Plus.

> [!WARNING]
>
> 1. I have not systematically studied HTML / CSS / JS / TS / Vue,
>    so the code quality may not be very high.
> 2. This project contains a large amount of AI-generated code.
>    Only basic reviews were performed to ensure the functionality works
>    and that no malicious code is included.
>    The overall quality/performance may still have issues to some extent —
>    thank you for your understanding.
> 3. PRs are welcome.

### Build

#### For Chrome

```sh
git clone https://github.com/Redlnn/lemon-new-tab.git
cd lemon-new-tab
pnpm install
# pnpm dev  # Run development mode, opens in a standalone browser
# Build
pnpm build  # Build as (unminified) Chrome extension
pnpm zip    # Package Chrome extension
```

#### For Firefox

```sh
git clone https://github.com/Redlnn/lemon-new-tab.git
cd lemon-new-tab
pnpm install
# pnpm dev  # Run development mode, opens in a standalone browser
# Build
pnpm build:firefox  # Build as (unpacked & unsigned) Firefox extension
pnpm zip:firefox    # Package Firefox extension
```

#### Build the Web Edition (Static Hosting)

```sh
git clone https://github.com/Redlnn/lemon-new-tab.git
cd lemon-new-tab
pnpm install
pnpm dev:web      # Start the Web edition dev server
pnpm build:web    # Build static assets to .output/web (with bundle boundary check)
pnpm preview:web  # Preview the Web production build locally
```

> The Web edition uses relative asset paths (`./`) by default and can be deployed directly to Cloudflare Pages, Vercel, GitHub Pages, EdgeOne Pages, or Nginx (root or subpath). To pin a custom base path, build with `VITE_BASE=/subpath/ pnpm build:web`. For self-hosted deployments, you can deploy [web/bing-proxy-worker.js](web/bing-proxy-worker.js) to Cloudflare Workers (setting `ALLOWED_ORIGINS` to your domain) and build with `VITE_BING_API_URL=https://your-proxy.example.com pnpm build:web`. Due to browser web sandbox restrictions, bookmarks, top sites, browser history suggestions, Jinrishici/Hitokoto, automatic remote favicons, and WebDAV sync remain extension-only.

## Known Issues

1. Some Chromium-based browsers on Windows may freeze at startup.
   Disabling **GPU hardware acceleration** or switching
   **Choose ANGLE graphics backend** to `OpenGL` in
   [Experiments](chrome://flags/#use-angle) can help.

   > - Likely caused by GPU driver or system issues.
   > - Chromium discourages rendering via OpenGL API, but other settings may also help (might reduce stutter but risk frame drops).

2. Edge on some Windows devices may show a black screen when using a video wallpaper. Disabling hardware acceleration does not resolve it, but setting the wallpaper container's `filter` to `none` restores the video. In the investigated case, the browser installation was found to be damaged; reinstalling the browser can help.

## Credits

- [Lime Start Page](https://limestart.cn/): Inspiration for Lemon Start Page.
  Layout, animations, and some CSS were referenced.
- [Light Tab Page](https://github.com/Devifish/light-tab-page):
  Source of custom wallpaper storage implementation.
- [Jinrishici](https://www.jinrishici.com/) and [Hitokoto](https://hitokoto.cn/): Quote providers.
- [Deskland](https://github.com/BLEZZ0102/Deskland): Source and inspiration for dynamic wallpapers.

## License

This project's code is open-sourced under the AGPL-3.0 License. Third-party code, assets, and brand identifiers may be subject to their own licenses or rights; see [third-party notices](THIRD_PARTY_NOTICES.md) for details.

> This project has been open-sourced under the AGPL-3.0 License since version v3.2.3 (commit 65a894c0d8009d274618c5004a634d7359b2b0a6). Previous versions were open-sourced under the MIT License.
