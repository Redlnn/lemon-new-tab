# Changelog

> Translated by AI from Chinese.

## Happy New Year 🎇

See you in 2027! Lemon New Tab **5.0** is here to ring in the New Year with you 🍋

This release adds the Web Edition and mobile adaptation. In the year ahead, may every new tab feel clean and effortless—wishing you a Happy New Year and all the very best!

This project is temporarily entering light maintenance mode until the Chinese New Year, focusing on user-requested feature updates and bug fixes. Wishing everyone an early Happy Chinese New Year and happiness to you and your family!

## 5.1.0 (Jan 2, 2027)

### New Features✨

- **Built-in Apps:** Added vertical drag-and-drop sorting for the action-bar app pill list (via email @fadventp).
- **Built-in Apps:** Added collapsible multi-event display for Countdown pills (via email @fadventp).
- **Performance:** Added support for the system “Reduce Motion” preference (can override the system setting).
- **Performance:** Added support for the system “Reduce Transparency” preference (can override the system setting).
- **Navigation:** Added inline creation and renaming directly inside the group/folder picker ([#140](https://github.com/Redlnn/lemon-new-tab/issues/140)).
- **Bookmarks:** Added a quick shortcut in the bookmark sidebar to open the browser's built-in bookmark manager ([#139](https://github.com/Redlnn/lemon-new-tab/issues/139)).
- **Quote:** Added a setting to adjust the bottom offset ([#142](https://github.com/Redlnn/lemon-new-tab/issues/142)).

### Improvements⚡️

- **Built-in Apps:** Allowed unpinning the Countdown cover event so the nearest event is shown by default.
- **Built-in Apps:** Redesigned the Countdown date picker to match the UI style, with touch swipe and narrow-screen support.
- **Built-in Apps:** Added smooth expand/collapse and corner-radius transition animations for Countdown pills and desktop widgets.
- **Navigation:** Always show the Add Link button in Quick Links edit mode while preserving the current group page ([#141](https://github.com/Redlnn/lemon-new-tab/issues/141)).
- **Quote:** Improved dynamic space avoidance and automatically hide Quote while editing Quick Links ([#142](https://github.com/Redlnn/lemon-new-tab/issues/142)).
- **Dock:** Enabled Launchpad by default when turning on the Dock.
- **UI:** Kept the Settings button in an active state while its menu is open.
- **Theme:** Removed Global Color Mode under Monet and aligned Monet styling with Material Design guidelines.
- Reduced extension package and asset size and improved loading performance.
- Updated multilingual translations and improved interaction smoothness and overall stability.

### Bug Fixes🐛

- **Bookmarks & Navigation:** Fixed an issue where browser-internal URLs could not be opened from Bookmarks and Quick Links ([#139](https://github.com/Redlnn/lemon-new-tab/issues/139)).
- **Navigation:** Fixed icon caching failures on restricted sites and stale failure states after clearing the icon cache (via email @altriamorgan).
- **Navigation:** Fixed auto-generated text icons rendering blank when titles start with invisible characters.
- **Navigation:** Fixed Launchpad being covered by action buttons and pinned desktop widgets (via email @altriamorgan).
- **Navigation:** Fixed Launchpad folder icons not displaying and causing layout collapse ([#144](https://github.com/Redlnn/lemon-new-tab/pull/144) by [@wan0ge](https://github.com/wan0ge)).
- **Wallpaper:** Fixed jumping and flickering on Rain, Cosmos, and Aura animated wallpapers while resizing the window.
- **UI:** Fixed action buttons retaining focus styling after pointer clicks.
- **UI:** Fixed open context menus and popovers staying visible when opening the bookmark sidebar or Launchpad via right-click (via email @altriamorgan).
- **Theme:** Fixed appearance preset apply and restore state mismatches.

## 5.0.1 (Dec 28, 2026)

To make things feel lighter and less bloated, the following adjustments have been made:

### Improvements⚡️

- Streamlined the default fresh-install home screen: Quote, the built-in apps entry, and startup greetings are now off by default, and Quick Links no longer shows pinned icons by default.
  > Existing users will need to turn off the corresponding settings manually.
- **Settings:** Collapsed complex options into Advanced Settings.
- **Settings:** Removed several low-frequency or redundant setting toggles.
- **Clock:** Removed the legacy/new style switch and unified the clock style, with independent controls for showing seconds and AM/PM.

### Bug Fixes🐛

- **Bookmarks:** Fixed a blank white list when reopening the bookmark sidebar ([#138](https://github.com/Redlnn/lemon-new-tab/issues/138)).
- **Popup:** Fixed the extension popup collapsing to a squished width ([#135](https://github.com/Redlnn/lemon-new-tab/issues/135), [#137](https://github.com/Redlnn/lemon-new-tab/issues/137)).

## 5.0.0 (Dec 27, 2026)

### New Features✨

- Added the Web Edition, with full adaptation for touch, narrow-screen, foldable, and other mobile devices.
- **Built-in Apps:** Added To-Do List, Pomodoro, Timer, and Countdown apps.
- **Built-in Apps:** Added pinned desktop widgets and collapsible pills along page edges with drag sorting.
- **Built-in Apps:** Added context menu controls for pinned desktop widgets and pills.
- **Built-in Apps:** Added a quick-access apps entry in the action bar with a customizable app list.
- **Search:** Added browser bookmark search suggestions in the search bar.
- **Navigation:** Added customizable background colors and shapes for text icons.
- **Navigation:** Added auto-colored text icons.
- **Navigation:** Added a hover animation style setting for Quick Links icons.
- **Navigation:** Added a management dialog for hidden Top Sites.
- **Wallpaper:** Added Cosmos, Rain, and Aura animated wallpapers.
- **Wallpaper:** Added category filtering and custom random pool selection in the wallpaper picker.
- **Wallpaper:** Added parallax effects to animated wallpapers.
- **Wallpaper:** Added tilt-driven wallpaper parallax on touch devices.
- **Wallpaper:** Added drag-to-ripple water trails on Beach and Ocean wallpapers.
- **Bookmarks:** Added swipe gestures on blank areas on touch devices to open the bookmark sidebar.
- **Bookmarks:** Added multi-select batch adding to Quick Links.
- **Bookmarks:** Added multi-select batch deletion.
- **Notes:** Added note search.
- **Notes:** Added local draft autosave.
- **Notes:** Added Markdown export and copy support.
- **Notes:** Added copying notes as images.
- **Notes:** Added Undo and Redo buttons to the editor toolbar.
- **Theme:** Added one-click appearance presets with restore support.
- **Performance:** Added background dimming on search focus.
- **Settings:** Added in-settings keyword search.
- **Settings:** Added a “Reset this page” button to each Settings page.
- **Layout:** Added an option to hide the clock and date in minimal mode.
- **Mobile:** Added adaptive status bar theme colors.
- **Mobile:** Improved layout adjustment and avoidance when the touch keyboard opens.
- Added update availability notices.

### Improvements⚡️

- **Layout:** Adjusted the default main-area position.
- **Layout:** Refined the clock and date visibility setting when elements fade out.
- **Built-in Apps:** Redesigned the built-in apps manager.
- **UI:** Improved contrast for the action bar and desktop widgets over dark wallpapers.
- **UI:** Refined segmented control sizing and active-state contrast.
- **UI:** Enhanced active sidebar highlighting in Global Color Mode.
- **Clock:** Adjusted the clock-to-date spacing range.
- **Wallpaper:** Adjusted the default animated wallpaper frame rate.
- **Wallpaper:** Improved the Bing daily wallpaper loading indicator.
- **Wallpaper:** Random animated wallpaper switches immediately once enabled.
- **Navigation:** Disabled title gap and extra width settings when titles are hidden.
- **Navigation:** Removed the fallback-to-title-initial icon toggle.
- **Notes:** Refined the Notes interface and editing experience.
- **Notes:** Localized the editor toolbar and menus.
- **Search:** Moved the restore built-in search engines option into the Search Engine Preferences dialog.
- **Search:** Refined the Search settings layout.
- **Dock:** Added a notice when enabling Dock automatically moves the action buttons.
- Refined layouts and touch interactions across mobile and narrow screens.
- Improved startup speed, interaction smoothness, and overall stability while reducing resource size.
- Updated startup greetings, FAQ, multilingual translations, Privacy Policy, Terms of Service, and contact email.

### Bug Fixes🐛

- Fixed Search and Launchpad search matching built-in apps on certain keywords.
- **Wallpaper:** Fixed animated wallpaper resume delay on window refocus.
- **Wallpaper:** Fixed premature pause before wallpaper entrance animations finish.
- **Wallpaper:** Fixed online wallpaper refresh not working when caching is disabled.
- **Wallpaper:** Fixed refresh failures for certain online wallpapers.
- **Wallpaper:** Fixed false cache-failure warnings during Monet color extraction for online wallpapers.
- **Wallpaper:** Fixed a brief global color flash when enabling Monet colors.
- **Wallpaper:** Fixed drag-sorting issues in the wallpaper picker.
- **Navigation:** Fixed Launchpad grid jumping during search.
- **Navigation:** Fixed unexpected Launchpad repagination when the touch keyboard opens.
- **Navigation:** Fixed icon shadow clipping and adjacent-page bleed when Quick Links titles are hidden.
- **Navigation:** Fixed fewer-than-expected Quick Links columns on narrow screens when titles are hidden.
- **Navigation:** Fixed edge clipping on the built-in Bilibili icon when scaled on hover.
- **Quote:** Fixed Quote overlapping a tall bottom Dock.
- **Layout:** Fixed narrow-screen dialog widths and short-viewport clock spacing.
- **Clock:** Fixed the clock not springing back after being tapped on touch devices.
- **Settings:** Fixed keyboard navigation issues in Performance settings.
- **Settings:** Fixed accidental Dock Launchpad locking.
- **Settings:** Fixed context menu interaction issues.
- **Sync:** Fixed WebDAV sync timeouts and missed background wake-up triggers in certain scenarios.
- **Notes:** Fixed exported note images not matching preview styles.
- **Notes:** Fixed misaligned editor corners and footer on Safari.

## 4.3.2 (Dec 14, 2026)

### New Features✨

- **Themes:** Monet color extraction now works with solid-color wallpapers.
- Add four new startup greetings.

### Bug Fixes🐛

- **Wallpaper:** Fixed an issue that prevented switching to an animated wallpaper from another wallpaper when random animated wallpapers were enabled
  ([#132](https://github.com/Redlnn/lemon-new-tab/issues/132)).

## 4.3.1 (Dec 13, 2026)

### New Features✨

- **Navigation:** Added an option to hide custom links in Quick Links when grouping and folder mode are disabled
  ([#131](https://github.com/Redlnn/lemon-new-tab/issues/131)).
- **Clock:** Added a slider to adjust the spacing between the time and date.
- **Languages:** Added Japanese UI translation and localized date formatting for Japanese and Turkish.

### Improvements⚡️

- **Settings:** Added hover tooltips explaining why disabled switches are locked and converted several inline notes into compact hover tooltips.
- **Clock:** Updated the clock transparency slider to support direct numeric input.
- Refined multilingual translations across locales.

### Bug Fixes🐛

- **Wallpaper:** Fixed misaligned wallpaper source card heights in the wallpaper picker for certain languages.
- Fixed placeholder formatting issues in several translations.

## 4.3.0 (Dec 13, 2026)

### New Features✨

- **Wallpaper:** Added support for random animated wallpapers
  ([#126](https://github.com/Redlnn/lemon-new-tab/issues/126)).
- **Navigation:** Added folder support to Quick Links and Launchpad
  ([#129](https://github.com/Redlnn/lemon-new-tab/issues/129)).
- **Navigation:** Custom links now support text icons
  ([#129](https://github.com/Redlnn/lemon-new-tab/issues/129)).
- **Navigation:** Added a quick edit mode to the Quick Links and Launchpad context menus
  ([#129](https://github.com/Redlnn/lemon-new-tab/issues/129)).
- **Navigation:** Added an option to hide custom links in the Dock when grouping and folder mode are disabled
  ([#130](https://github.com/Redlnn/lemon-new-tab/issues/130)).
- **Wallpaper:** Renamed the Map wallpaper to “Old Map” and added a dedicated night palette and town lights.
- **Wallpaper:** Improved the beach wallpaper's night scene and kayak interactions, and added a blue tears effect.
- **Wallpaper:** Added a girl character to the Meadow wallpaper, with options to choose her or switch characters randomly.
- **Wallpaper:** Meadow cats now face a random direction.
- **Sync:** Added orphaned data management to prevent leftover files from using up cloud storage quota in some cases.

### Improvements⚡️

- **Wallpaper:** Improved animated wallpaper rendering and video memory usage, with fewer unnecessary redraws when paging.
- **Bookmarks:** Improved bookmark sidebar loading and refreshing.
- **Search:** Improved the shadow around search suggestions in dark mode.
- Switched Monet color extraction to the 2025 specification and refined component colors in global color mode.
- Refactored and consolidated duplicate code to reduce code size and improve performance.
- Improved the wording in sync conflict management.
- Improved new tab startup, settings saves, and frequent interactions.
- Improved WebDAV sync, conflict handling, and data recovery performance and reliability.
- Removed several dependencies and optimized media assets to reduce bundle size.
- Added a tip for WebDAV users of gateways such as AList and OpenList to enable Native Proxy.

### Bug Fixes🐛

- **Wallpaper:** Improved video wallpaper rendering and error handling.
- **Quote:** Fixed the quote text displaying an incorrect color on hover in dark mode
  ([#128](https://github.com/Redlnn/lemon-new-tab/issues/128)).
- **Search:** Fixed search terms containing dots being mistaken for URLs and opened directly
  ([#131](https://github.com/Redlnn/lemon-new-tab/issues/131)).
- **Bookmarks:** Fixed Chromium bookmark changes not refreshing promptly and context menu actions using stale data.
- **Navigation:** Fixed looped paging animations.
- **Wallpaper:** Fixed flickering in the Meadow boy's running animation.
- **Wallpaper:** Fixed animated wallpaper cloud size controls.
- **Wallpaper:** Fixed flickering caused by preloading Monet colors for random wallpapers.
- Removed duplicate cards from the FAQ.

## 4.2.0 (Nov 22, 2026)

### New Features✨

- **Wallpaper:** Redesigned the wallpaper picker and added four new animated wallpapers.
- **Quick Links:** You can hide "Add Link" button now.

### Improvements⚡️

- **Icons:** When adding a Bilibili link, the blue built-in icon is now used by default instead of the fetched app-style icon.
- **Icons:** Updated the built-in Google icon.
- **Quick Links:** Renamed “Unpin” to “Remove” in link context menus.
- **Search:** Improved the clickable area of the search button in the search bar.
- Removed the acknowledgment of the quote provider from the About page.
- Improved overall new tab page performance.
- Improved popup opening performance.

### Bug Fixes🐛

- **Quick Links:** Prevented blank names when adding or editing links.

## 4.1.0 (Oct 17, 2026)

### New Features✨

- **Layout:** The main content area can now be positioned from the bottom, with search suggestions opening upward.
- **Dock:** Dock can replace Quick Links. Opening the Launchpad moves Dock to the bottom of the page.
- **Dock:** When grouping is enabled, choose which group to display in Dock. The Default group is selected initially.
- **Dock:** Other groups can be shown as folders. Click to expand their links in a scrollable panel showing up to three rows, with support for adding links and context menus.
- **Settings:** Closing and reopening Settings within the same new tab now preserves the last open page and scroll positions by default. Enable “Don't save settings window scroll position” under Other → General to reset only the scroll positions.

### Improvements⚡️

- Optimize performance and resource usage
- **Dock:** Moved the “Open in New Tab” option to Dock's General settings.

### Bug Fixes🐛

- **Settings:** Fixed the missing back-to-menu button on settings detail pages after switching from desktop to narrow-screen layout.
- **Dock:** Fixed hover magnification failing for the pinned icon after pinning a website.
- **Sync:** Fixed some issues in the sync module.
- **Sync:** Fixed WebDAV connection checks failing because Nutstore does not allow deleting the top-level directory
  ([#123](https://github.com/Redlnn/lemon-new-tab/issues/123)).
  > Added an option to choose whether to delete the top-level directory when clearing WebDAV cloud data; deletion may fail.

## 4.0.1 (Oct 04, 2026)

### New Features✨

- **Quick Links:** Right-click or long-press a group title to open a Rename / Delete menu. In scroll mode, Move Up / Move Down actions let you reorder groups.
- **Launchpad:** Added a rename button beside each group title to edit it directly.

### Improvements⚡️

- **Quick Links:** Group tabs in paging mode stay visible on touch devices and devices with both touch and mouse input. They also remain visible when the pointer moves away while editing a title or using a group menu.
- **Quick Links/Launchpad:** Hid the default group's delete action. Group menus also hide unavailable sorting actions at the first or last position.
- **Settings:** Combined Quick Links scroll and paging modes into one switch, with browsing-mode recommendations based on screen width.

### Bug Fixes🐛

- **Touch screens:** Fixed tapping a blank area to dismiss the search box, quote, or menu accidentally opening the bookmarks sidebar or Launchpad.
- **Quick Links:** Fixed double-clicking a group title in scroll mode failing to start renaming.
- **Quick Links:** Fixed abnormal title spacing after adding groups ([#122](https://github.com/Redlnn/lemon-new-tab/issues/122)).
- **Quick Links:** Fixed incorrect vertical alignment of group title text in paging mode.
- **Settings:** Fixed switch shadows being clipped on the right in narrow-screen settings dialogs.

## 4.0.0 (Oct 03, 2026)

### Breaking Changes💥

- Removed the browser-dependent cloud sync feature, which could not guarantee reliable behavior; WebDAV sync is now used instead.

### New Features✨

- **Clock:** Added a Gradient Clock option under Colorful Clock Numbers. Time digits and separators use a gradient that follows the theme color and adapts to light and dark modes.
- **Layout:** Added a date-size control.
- **Layout:** Added double-clicking the blank background to toggle minimal mode.
- **Layout:** Added an option to keep the clock and date visible while page elements fade when inactive.
- **Wallpaper:** Added support for multiple local images or videos, with random or sequential rotation on new tabs.
- **Wallpaper:** Redesigned the wallpaper picker to support batch removal and sorting of local wallpapers.
- **Wallpaper:** Added an option to show or hide the wallpaper download button.
- **Wallpaper:** Added support for saving the current local image or video.
- **Search:** Added an option to disable search suggestions.
- **Search:** Added an option to left-align search input text.
- **Search:** Added a Tips shortcut in the search-engine menu on the left side of the search box to open Search Preferences directly.
- **Search:** Added direct navigation to the target URL when entering a URL.
- **Search:** Added inline calculation results when entering an expression.
- **Search:** Search suggestion sources can now be selected individually: calculator, URL detection, Quick Links, Top Sites, browser history, extension search history, and search engine suggestions.
- **Search:** Added browser history suggestions matched by title or URL. First use requires permission, and the number of suggestions is adjustable.
- **Bookmarks:** When adding a bookmark to Quick Links, the current Quick Links group is selected by default.
- **Bookmarks:** Added remembered width for the bookmarks sidebar.
- **Launchpad:** Added an icon-size control.
- **Launchpad:** Added opening the Launchpad by right-clicking a blank area of the new tab page, similar to Lemon Start Page.
- **Notes:** Added built-in notes with Markdown editing and source view, reading preview, pinning, deletion, and image export.
- **Notes:** The Notes shortcut can be added to or hidden from Quick Links through Built-in App Management, and hiding it can be undone.
- **Sync:** Added experimental WebDAV backup and sync.
- **Settings:** Reorganized settings sections and appearance.
- **New Tab:** Added randomly selected localized greetings for each time of day. They appear once per browser session and can be turned off under Other → General.
- **Dock:** Added an entrance animation with an individual toggle in Performance & Effects.
- **Quick Links, Dock, and Launchpad:** When a site has no favicon, its first title character can be used as the link icon.
  > Chromium-based browsers require icon caching to be enabled.
- **Quick Links, Dock, Launchpad, and bookmarks sidebar:** Added support for opening links in an incognito window from the context menu.
- Added Turkish localization.

### Improvements⚡️

- Improved performance across modules for faster responses and lower memory usage.
- Addressed potential bugs to improve stability.
- Removed third-party favicon services to reduce extra third-party requests.
- Limited concurrent favicon fetches to prevent a burst of requests.
- Clearing wallpaper or icon caches now reloads open new-tab pages and provides clearer failure hints and recovery.
- Simplified some settings UI wording and reordered options.
- **Settings:** Updated automatic changelog display: major upgrades still open it, while automatic display for minor upgrades can be disabled under Other → General.
- Optimized drag-and-drop experience across modules.
- **Settings:** Narrow-screen dialogs now fit the screen width, with transitions when sections expand or collapse.
- **Sync:** Temporary network failures are retried automatically. After credentials expire or server permission is lost, sync can be resumed by updating credentials or granting permission in Settings.
- **Sync:** Disabling a data category preserves its cloud data; re-enabling it resumes comparison between local and cloud changes.
- **Touch screens:** Tapping a blank area of the new tab page can trigger the configured Launchpad or bookmarks-sidebar action.
- **Quick Links:** In grouped mode, changed the Top Sites context-menu label from “Pin” to “Add to Quick Links”.
- **Quick Links:** Improved Quick Links performance.
- **Bookmarks:** Improved bookmarks-sidebar loading and sorting performance.
- **Bookmarks:** Improved the interaction for dragging to reorder bookmarks.

### Bug Fixes🐛

- Fixed Top Sites icons sometimes jumping.
- Fixed a failed local-wallpaper write potentially deleting the current wallpaper.
- Fixed incomplete bookmark-search results caused by stale search caches.
- Fixed Dock items jumping or appearing outside the first screen during initialization.
- Fixed Quick Links icons occasionally showing stale icons or flickering when the URL changes.
- Fixed incorrect clock and quote text colors in inverted-color mode.
- Fixed the Popup menu failing to load.
- Fixed Quick Links icons jumping during pagination at certain page widths, and prevented titles from the previous or next pages from being visible.
- Fixed keyboard navigation clearing the search box and triggering new search suggestions.
- Fixed styling issues in some components.
- **Quick Links/Search:** Fixed editing, moving, or deleting the wrong item after another page changed the order.
- **Permissions/Bookmarks:** Fixed permission flows getting stuck after closing the dialog, context-menu bookmark creation failing, matching folders omitting descendants, and bookmark names missing from deletion confirmations.

## 3.5.0 (Aug 01, 2026)

### New Features✨

- Added separate corner-radius controls for the search box, Quick Links icons, quote widget, action buttons, and other shared components.
- Added an independent corner-radius control for the Dock.
- **Wallpaper:** Bing Daily Wallpaper now supports 1080p and 4K (UHD) resolution selection.
- **Search:** Added built-in search engine sorting and hiding

### Improvements⚡️

- Improved loading and interactions across the new tab page, Quick Links, search suggestions, and settings dialog for smoother startup and use.
- Improved cross-device sync scheduling to reduce the risk of older data overwriting newer settings.
- Improved loading performance.

### Bug Fixes🐛

- Fixed misaligned color pickers in some dialogs.
- Fixed expanded bookmark folders sometimes collapsing after drag-and-drop sorting.
- Fixed wallpaper flickering when switching wallpapers.
- Fixed Quick Links items not showing their full title on hover.
- Fixed cases where new tabs could crash or freeze.
- Fixed reordered Quick Links not being saved in Firefox.
- Fixed duplicate entries between Quick Links and Top Sites in the Dock when grouping mode is enabled.

## 3.4.0 (Jul 04, 2026)

### New Features✨

- **Performance & Effects:** Added separate background transparency and blur controls for the search box, Quick Links, Dock, Launchpad, bookmarks sidebar, dialogs, quote widget, action buttons, and other components.
- **Clock:** Added transparency control.

### Improvements⚡️

- Reorganized the Performance settings page so animation, transparency, and blur effects are managed together, with a one-click reset for transparency and blur.
- Improved accessibility semantics and keyboard interactions.
- When Dock is enabled, page messages now appear from the top to avoid covering the bottom Dock.

### Bug Fixes🐛

- Fixed an issue where the action button position setting could still show bottom options after Dock was enabled.
- Fixed an issue where Launchpad could miss its opening animation the first time it was opened.

## 3.3.2 (Jun 24, 2026)

### New Features✨

- Added a prompt to enable caching when using online wallpapers, reducing repeated downloads and keeping cached wallpapers available offline.

### Improvements⚡️

- Improved loading performance for Quick Links, bookmarks, and custom search engine lists.

### Bug Fixes🐛

- Fixed an issue where Bing wallpapers might fail to load.
- Fixed an issue where Bing wallpaper information was missing from the wallpaper picker when Bing wallpaper was not enabled.

## 3.3.0 (Jun 21, 2026)

### New Features✨

- **Quick Links:** Added group support, including creating, renaming, sorting, deleting groups, and moving links between groups.
- **Quick Links:** Added press-and-drag sorting across groups, making grouped link management more flexible.
- **Quick Links:** Added support for dragging links from Top Sites and pinning them to Quick Links.
- **Launchpad:** Added support for Quick Links groups, with most visited sites available in grouped mode.
- **Quick Links:** Added a scrolling mode for smoother browsing when you have many links, especially on mobile devices.
- **Quick Links:** Added a "Loop Pages" setting to control whether pagination wraps at the first and last pages.
- **Quick Links:** Custom icon upload now supports larger images, with a performance warning before using large images.

### Improvements⚡️

- Unified Quick Links wording across the extension to reduce mixed terms such as "Shortcut" and "Quick Access".
- Improved interaction details for Quick Links pagination, scrolling, and grouped mode.
- Improved first-screen loading speed, so the new tab page starts faster.
- Automatically disables some mouse-only interaction settings on touch-only devices to reduce unavailable options.
- Improved loading performance.

### Bug Fixes🐛

- Fixed some potential bugs to improve stability.
- Fixed bookmark dragging issues and a possible crash when opening the bookmarks sidebar with no bookmarks.
- Fixed an issue where pressing `Esc` to close an IME candidate popup inside a dialog could also close the dialog.
  ([#91](https://github.com/Redlnn/lemon-new-tab/issues/91))

## 3.2.3 (May 21, 2026)

📄 Starting from this version (commit 65a894c), this project has switched to the AGPL-3.0 License. Previous versions under the MIT License still apply to the versions released at that time.

### New Features✨

- Added a new layout settings page, with support for adjusting the positions of the main area and action buttons.
  ([#790](https://github.com/Redlnn/lemon-new-tab/issues/790))
- Added a new "Expanded Width After Activation" setting for the search box, so you can adjust its width to your preference.
  ([#80](https://github.com/Redlnn/lemon-new-tab/issues/80))
- The quote widget now supports custom sources, allowing you to add your own favorite text.
  ([#85](https://github.com/Redlnn/lemon-new-tab/issues/85))

### Improvements⚡️

- Improved Top Sites deduplication logic: the same URL will no longer appear twice just because of a trailing `/`.
- Improved styles for parts of the page.
- Improved performance and reduced memory usage.

### Bug Fixes🐛

- Fixed an issue where search history could not be displayed correctly in the previous version.
  ([#82](https://github.com/Redlnn/lemon-new-tab/issues/82))
- Fixed some style issues.

## 3.2.2 (May 9, 2026)

### New Features✨

- Add a welcome message for new users and enable icon cache prompts.
- Brand new icon caching mechanism that attempts to fetch higher-quality website icons and caches them to improve loading speed and visual experience on subsequent visits.
  ([#71](https://github.com/Redlnn/lemon-new-tab/issues/71))
- **Experimental:** Refactored cloud synchronization to avoid configuration overwrite issues caused by synchronization as much as possible.
  ([#74](https://github.com/Redlnn/lemon-new-tab/issues/74))
  > PS:
  >
  > 1. Due to the complexity and uncertainty of browser synchronization strategies, this is an experimental feature. Please enable it with caution and make sure to back up your data.
  > 2. Due to significant changes in the data structure, enabling this will clear the original cloud data and re-upload the current configuration.

### Improvements⚡️

- Performance optimizations.
- Added terms of service and privacy policy to the repository and official website.

### Bug Fixes🐛

- Fixed an issue where wallpapers were loading slowly, now the wallpaper loading speed has been greatly improved.
- Fixed an issue where icons were too small when adding links.
- Fixed an issue where errors appeared in the console every time the new tab page was opened.
- Fixed an issue where notification animations disappeared.
- Fixed white edges appearing at the edges when wallpaper parallax is enabled.
- Fixed white flash on Linux + Chromium when starting in dark mode.
  ([#72](https://github.com/Redlnn/lemon-new-tab/issues/72))
- Fixed potential bugs.

## 3.2.0 (Mar 15, 2026)

### New Features✨

- Added a bottom Dock bar and Launchpad
- Added idle fade-out for page elements
- Full keyboard navigation support (`Tab` + arrow keys)
- Support for adding borders to the search bar and Quick Links for better visual appearance
- **Background:** Support for saving the currently displayed wallpaper
- **Background:** Support for enabling parallax effect
- **Quote:** Added one-click copy
- **Clock:** Added a new clock style with more font sizes and date font weight options
- **Clock:** Added colorful clock toggle
- **Search:** Pressing `Tab` now shows a toast with the current search engine name

### Improvements⚡️

- Optimized performance and refined details
- Minor adjustments to UI elements and translations
- Settings items are now hidden when the corresponding feature is disabled
- Real-time synchronization of settings changes across multiple open tabs
- Improved dark mode switching experience
- **Quote:** Added click animation
- **Search:** Disabled the search bar expansion animation on startup by default due to performance issues on most devices
- **Background:** When caching is enabled, cached wallpapers will continue to be used even after expiration if new wallpapers cannot be fetched
- **Clock:** Font size now uses a slider, up to 200px
- **Cloud Sync:** No longer syncs Monet colors, wallpaper cache, or custom search engines
- **Background:** The mask now only provides an on/off switch, with opacity controlled by color values to differentiate between day and night mode transparency

### Bug Fixes🐛

- Fixed animation stutter when opening the settings panel for the first time
- **Search:** Fixed an issue where clicking the quote widget while the search bar was focused caused it to lose focus
- **Quote:** Fixed an issue where it would not display in certain cases when "Always Show" was enabled

## 3.1.0 (Feb 14, 2026)

### Happy Chinese New Year🧨

Wishing you a happy Chinese New Year! May your days be as fresh and wonderful as lemons! Thank you for your continued support and feedback, and we look forward to continuing to accompany you in the new year!

### New Features✨

- **Quick Links:** Added "Title Expand Width" and "Icon and Title Spacing" settings
  ([#65](https://github.com/Redlnn/lemon-new-tab/issues/65))
- **Bookmarks Bar:** You can now bookmark Quick Links to browser bookmarks via the right-click menu
- **Bookmarks Bar:** Added support for editing and deleting bookmarks
- **Bookmarks Bar:** Added support for dragging to reorder bookmarks
- **Bookmarks Bar:** Added support for collapsing other/all sibling directories
- **Bookmarks Bar:** Added support for setting the default sort order for the Bookmarks Sidebar
  ([#68](https://github.com/Redlnn/lemon-new-tab/issues/68))
- **Clock:** Added support for setting clock font weight
- **Clock:** Added support for setting AM/PM font size to follow time font size
- **Clock:** Added support for setting clock font size (small, medium, large)
- **Search:** The search bar now supports closing with the Esc key.
- **Online Wallpaper:** Added support for caching and manual refresh.
  ([#69](https://github.com/Redlnn/lemon-new-tab/issues/69))

### Improvements⚡️

- Optimized performance and refined details.
- Improved mobile layout stability (alignment, jitter, overlap)
- Force refresh when switching to Bing wallpaper
- Monet color extraction updated to the 2025 spec
- **Quick Links:** Improve pagination logic
- **Quick Links:** Optimized the trigger priority of swipe pagination and
  drag sorting for Quick Links when touching
  > Now pagination is less likely to trigger drag sorting
- **Quick Links:** Adjust the order and icon thickness of the link right-click menu options
- **Quick Links:** Refactored Quick Links layout logic for better performance and mobile support
- **Bookmarks Bar:** In the bookmark sidebar, folders are only placed at the front when not in original sorting
- **Bookmarks Bar:** Changed the default sorting of the bookmark sidebar to original sorting
- **Bookmarks Bar:** Allow multiple same-level directories to be expanded in the bookmark sidebar
- **Bookmarks Bar:** Default to expanding the first top-level directory with content
- **Clock:** Adjusted the placement of AM/PM in English environments to be before the time

### Breaking Change💥

- Compatibility with old version configurations has been removed. If unsupported configuration data is encountered, a prompt will appear to reset settings and clear data
- **Quick Links:** Removed the “Show area background” option due to lack of maintenance and conflicts with the paginated layout style.

### Bug Fixes🐛

- Fixed security issues when importing settings
- Added missing settings version migration function for cloud sync
- Fixed issue where settings migration logic did not take effect
- Fixed issue where enabling cloud sync would overwrite cloud configuration
- Attempted to fix background loss when navigating back to the new tab on mobile
- **Search:** Fixed issue where changes to bookmarks made elsewhere would not sync
  to already opened new tab pages
- **Bookmarks Bar:** Fixed an issue where suggestions appeared after the search field lost focus
- **Quick Links:** Fixed an issue where some link titles were clipped when the window width was reduced
- **Quick Links:** Fixed an issue where parts of link titles from the previous and next pages were visible
- **Quick Links:** Fixed issue where Quick Links pagination flickered on Firefox
  ([#64](https://github.com/Redlnn/lemon-new-tab/issues/64))
- **Background:** Fixed issue where white background flickered briefly when first opening in dark mode
- **Settings:** Fixed issue where dark mode button did not follow system changes when "Follow

## 3.0.1 (Jan 02, 2026)

### Bug Fixes🐛

- Fixed issue where link icon background blur did not work on Firefox
  ([#64](https://github.com/Redlnn/lemon-new-tab/issues/64))

## 3.0.0 (Jan 01, 2026)

### Happy New Year🎇

1. Now you can click the browser extension toolbar icon to quickly add the current page to Quick Links!
2. Quick Links can now be paginated!
3. Adjusted and unified corner radii across the board, ushering in the "Age of Big Corners"!

### New Features✨

- Support setting Quick Links to open in a new tab by default
- Support adding the current page to Quick Links from the browser toolbar button
- Support adding pages to Quick Links from the bookmarks sidebar
  ([#55](https://github.com/Redlnn/lemon-new-tab/issues/55))
- Quick Links support pagination
  ([#57](https://github.com/Redlnn/lemon-new-tab/issues/57))
  > Pagination methods:
  >
  > 1. Click the pagination buttons to switch pages (for devices with a mouse only)
  > 2. Scroll the mouse wheel in the Quick Links area to switch pages (for devices with a mouse only)
  > 3. Support touch swipe gestures to switch pages (for touch-enabled devices only)
  > 4. Click the page indicators below the Quick Links area to switch pages
- Support customizing the relative size of link icons to their containers
  ([#58](https://github.com/Redlnn/lemon-new-tab/issues/58))
- When the search box is always expanded,
  support displaying the search engine icon and search button by default
  ([#60](https://github.com/Redlnn/lemon-new-tab/issues/60))
- Support speeding up the display of the background at startup
  and disabling background transition animations
  ([#62](https://github.com/Redlnn/lemon-new-tab/issues/62))
- Support not hiding Quick Links when the search box is focused
  ([#63](https://github.com/Redlnn/lemon-new-tab/issues/63))
- Right-click menu supports copying link address and opening in a new window

### Improvements⚡️

- Cache Monet color extraction results for use on next startup to avoid abrupt changes
- When adding links, allow omitting the protocol prefix (http:// or https://)
- Optimize the styles of the "Add Link" and "Add Search Engine" dialogs
- Reduce the size of the pin icon for pinned links
  ([#61](https://github.com/Redlnn/lemon-new-tab/issues/61))
- Comprehensively adjusted all corner radii for a better visual experience
- Optimize right-click menu styles
- Optimized performance

### Bug Fixes🐛

- Fixed issue where link drag-and-drop sorting UI did not update
  ([#53](https://github.com/Redlnn/lemon-new-tab/issues/53))
- Fixed issue where changes to Quick Links on the new tab page
  were not promptly synced from cloud sync, popup menu, and other sources
- Fixed link title text shadow being cut off
- Fixed issue where pinned link icons were incorrect after using drag-and-drop sorting
- Fixed style issues in the search engine selector
- Fixed issue where the dark mode wallpaper would not immediately switch to the light mode wallpaper
  after deleting the dark mode wallpaper
- Fixed issue where Quick Links were displayed before they were fully loaded at startup
- Fixed issue where the left and right areas of quote could not trigger the bookmark sidebar with right-click
- Fixed issue where the most visited page titles could not be obtained on Firefox
- Fixed issue with quote appearance and disappearance animations
- Fixed several other minor issues

## 2.7.0 (Dec 10, 2025)

### Major Update🎉

Monet colors from Material Design 3 — bring softer, more dynamic hues to your new tab page!

### New Features✨

- Brand new dynamic theme color (Monet color extraction)
- Option to disable the search bar expansion animation on startup
- Support for displaying seconds in the clock
  > Enabling this feature increases performance usage

### Improvements⚡️

- Optimized launch speed
  - Optimized the appearance animations of the search bar and clock components
  - Optimized background image loading logic
  - Optimized bookmark loading logic
- Resets bookmark sorting when switching languages
- Optimized the style of the "Add New Link" window on narrow screens
- Adjusted wallpaper fade-in animation duration for a more elegant experience
- When searching bookmarks, if a folder name matches, all its children are displayed to avoid empty folders
- Optimized bookmark search performance

### Bug Fixes🐛

- Fixed button background issues in global color mode.

## 2.6.0 (Nov 23, 2025)

### New Features✨

- Brand new wallpaper selection page
- Support showing browser bookmarks for easy access to favorite websites

### Improvements⚡️

- Re-added the "Blinking Time Separator" setting in the clock settings page
- Added video wallpaper pause option in the performance settings page
- Added Bilibili link to the About page
- Adjusted the CopyRight link on the About page to personal homepage

### Bug Fixes🐛

- Fixed the issue where the background mask would flicker on startup
  ([#46](https://github.com/Redlnn/lemon-new-tab/issues/46))
- Fixed some misalignment issues in the Quote settings page
- Fixed style and layout issues of Quote on the About page
- Fixed settings button pop-up menu not transparent
- Fixed missing translations

## 2.5.4 (Nov 03, 2025)

### New Features✨

- One-click enable all performance settings
- Added two new theme colors
- Support for switching languages
- Support for exporting and importing favorite/pinned websites
  ([#45](https://github.com/Redlnn/lemon-new-tab/issues/45))
- Support for custom search engines (and import/export)
- Right-click to open link menu, removed the long-term display of the three-dot entry to optimize visual experience

### Improvements⚡️

- Adjusted translations for various languages
- Optimized saving logic; changing theme colors no longer has a delay
- Optimized code logic to improve performance
- Improved UI and UX
- Unified the naming of settings
- "Support Us" popup can now be closed with esc key and by clicking outside
- In the settings page, changing the search engine now opens the search engine switcher

### Bug Fixes🐛

- Fixed incorrect background color in the "Add Link" window
- Fixed issue where global font overrides were not applied

## 2.5.3.1 (Oct 25, 2025)

### Bug Fixes🐛

- Fixed issue where adjusting chunk settings caused loading order changes, leading to i18n failure.

## 2.5.3 (Oct 25, 2025)

### New Features✨

- Added Help and Feedback page
  ([#41](https://github.com/Redlnn/lemon-new-tab/issues/41))
- Support for disabling the transparency effect of Quote

### Improvements⚡️

- Cleaned up obsolete dark mode theme color switching logic
- Greatly enhanced the "Apply theme color to more elements" feature; now, when enabled, the theme color covers a wider range of elements
  - Enabling this feature + disabling transparency effect makes it very similar to Material You
- Adjusted color combinations on some pages to improve visual experience

### Bug Fixes🐛

- Fixed issue where switching colors did not have a transition effect.
- Fixed issue where wallpapers did not display in dark mode when only light mode wallpapers were uploaded and the wallpaper type was set to image.
  ([#40](https://github.com/Redlnn/lemon-new-tab/issues/40))
- Fixed missing styles.
- Fixed issue where the dark mode button state did not follow browser or system changes.
  ([#42](https://github.com/Redlnn/lemon-new-tab/issues/42))
- Fixed missing color transition animations for some elements on the settings page.
  ([#43](https://github.com/Redlnn/lemon-new-tab/issues/43))
- Fixed localization errors/missing translations.

## 2.5.2 (Oct 21, 2025)

### New Features✨

- Brand new macOS-style settings page
  ([#39](https://github.com/Redlnn/lemon-new-tab/pull/39))
- Added "Hide major update changelog" switch (enabled by default)
- Added `text-autospace: normal` to add spacing between CJK and non-CJK characters
- Support for hiding the search box and clock

### Improvements⚡️

- Cached search history for smoother input
- Cached search suggestions for smoother input
- Cached Quick Links for smoother resizing or settings adjustments
- About page now uses SVG icons for improved clarity
- Optimized performance when saving settings
- Optimized wallpaper loading and switching performance
- Optimized page loading speed

### Bug Fixes🐛

- Fixed issue where search suggestions did not appear or were unrelated to input when using CJK input methods
- Fixed issue where resizing the window did not refresh the Quick Links area
- Fixed issue where some styles were not applied
- Fixed missing shadow display on settings items
- Fixed missing rounded corners in the "Add Link" dialog
- Fixed dark mode not following system changes
- Fixed issue where color schemes were not reapplied in dark mode (26068c3)
- Fixed style conflicts

## 2.5.1 (Oct 12, 2025)

> This update fixes a potential issue where deleting wallpapers in the extension
> might not actually remove the wallpaper cache from the browser.  
> It is recommended to use the "Clear Wallpaper Cache" feature to clean up past caches.

### New Features✨

- Option to clear wallpaper cache separately

### Improvements⚡️

- Improved extension stability
- Optimized extension performance

> ~~MIUI couplets update~~ (just kidding)

### Bug Fixes🐛

- Fixed issue where changelog window did not pop up during major version updates
- Adjusted clock CSS styles to fix inconsistent spacing between time and date in different states
- Fixed issue where dark mode-specific wallpapers did not refresh correctly in dark mode

## 2.5.0 (Oct 11, 2025)

### New Features✨

- Added option to "Apply theme color to more elements"
- Revised and expanded preset color schemes with added color names
- For minor version updates, replaced changelog pop-up with a bottom notification message to avoid frequent interruptions
- Added red dot indicator at the bottom-right corner to show unread changelog updates
- Added automatic favicon fetching for Quick Links on Firefox (mostly ineffective due to cross-origin restrictions)
- Support editing pinned links
- Added automatic favicon fetching on Firefox (mostly defaults due to cross-origin restrictions)

### Improvements⚡️

- Changed default theme color
- Replaced i18n framework to prevent Windows from treating `zh-HK` as `zh-TW`, ensuring proper display of `zh-HK` translations display correctly
- Adjusted font weight of buttons and some links for better appearance
- Optimized button animations and styles
- Optimized clock formatting code to improve performance and readability
- Adjusted Element Plus i18n import method to enhance performance and reduce bundle size
- Removed obsolete code
- Notifications now appear from the bottom
- Adjust the positions of some options
- Improved performance and code maintainability
- Optimized configuration sync strategy
- Expanded the effective scope of performance options
- Input field no longer clears when adding a link with an invalid URL
- Less frequently used pages have been changed to dynamic imports to reduce memory usage and speed up loading times

### Bug Fixes🐛

- Fixed issue where dayjs i18n was not working
- Fixed time alignment issue when "Small Clock Font" is disabled
- Fixed incorrect style of the custom link icon upload button
- Fixed a missing translation
- Fixed an issue where the config version might not update in time
- Fixed issue where Quick Links could not be saved on Firefox
  ([#37](https://github.com/Redlnn/lemon-new-tab/issues/37))
- Fixed issue where dragging non-pinned links caused the Quick Links area to disappear
- Fixed misalignment issue when using SVG for custom link icons

## 2.4.1 (Sep 30, 2025)

### New Features✨

- Added performance options to the settings button at the bottom-right corner
- Added one-click disable effects, unified button styles on the settings page
- Added "back to top" buttons for increasingly long settings and changelog pages

### Improvements⚡️

- Added performance tips related to video backgrounds
- Performance optimizations
- Unified descriptions of performance options: previously “enable switch to disable xxx,” now “switch to turn off xxx”
- Standardized blur effects across the app (except for some that affect visuals)

### Bug Fixes🐛

- Fixed search bar animations not triggering on click
- Fixed CSS broken due to upstream updates

## 2.4.0 (Sep 25, 2025)

### Important Notice❗

- When upgrading from a version <2.3.0 to ≥2.3.0,
  the search box appearance and functionality may appear abnormal.
  However, this issue has not been fully reproduced yet.
  You can reselect the search engine in the settings page to resolve it.
  Thank you for your understanding.

### New Features✨

- **Support setting video wallpapers**
- Support disabling dialog popup animations

### Adjustments⚡️

- Improved CSS readability, fine-tuned details, and removed invalid CSS

### Fixes🐛

- Fixed an issue where a pure white or pure black background was unexpectedly
  applied when no background was set
- Fixed an issue where the menu failed to disappear after switching the search
  engine in the search bar

## 2.3.4 (Sep 17, 2025)

### New Features✨

- Added performance settings to disable high-performance effects for a better
  experience on low- and mid-range devices
- Added 2 new candidate search engines

### Fixes🐛

- Fix the issue where the clock is not centered when
  "Small Time Font" is turned on

## 2.3.3 (Sep 13, 2025)

### Fixes🐛

- Fix the issue where the clock is not centered when
  "Small Time Font" is turned on
- Fix some dialogs that are not internationalized

## 2.3.2 (Sep 07, 2025)

### New Features✨

- Added support for setting separate wallpapers for light and dark modes
  > If no dark mode wallpaper is set, the light mode wallpaper will be used as a fallback
- Added the ability to delete selected background images

### Fixes🐛

- Fixed an issue where resetting the extension data did not clear all caches
- Fixed an issue where the "Add Link" button's background blur was not applied

## 2.3.1 (Sep 02, 2025)

🎉 Today marks the first anniversary of Lemon New Tab — and thankfully,
it didn’t crash and burn along the way!
Huge thanks to everyone who supported, and tested it (in the best way).
Here’s to another year of making your browsing better!

### Fixes🐛

- Fixed abnormal state and ineffective issues with icon shadow toggle
- Fixed spacing issues on the Quick Links settings page

### Adjustments⚡️

- Cleaned up some redundant code

## 2.3.0 (Sep 01, 2025)

### Features✨

- Option to change the clock font to a smaller size (same as AM/PM)
- Customizable search box placeholder text
- Added search engine settings page
- Support for importing and exporting configuration files for easy backup and migration
- Enhanced quote feature: added caching and switchable APIs
- New option to keep quote always visible
- Quote supports toggling shadows and adjusting inverse colors
- Power-saving mode (can disable blinking time separator)
  > Probably no one keeps the new tab page open forever, right?

### Adjustments⚡️

- Due to browser policy restrictions, auto-focus on the search box has never worked properly,
  so the description has been changed to “Expand search box by default”
- Adjusted text and search box shadows, added Quick Links shadows for better visual appearance
- UI, UX, and animation refinements to enhance the user experience
- Moved the About section from Settings to a new dedicated About page
- The new About page and Search Engine Settings page share the bottom-right entry point with the main Settings page

### Fixes🐛

- Multiple stability improvements
- Fixed missing translations and several minor bugs.

## 2.2.3 (Jul 13, 2025)

### Optimization⚡️

- Automatically hide the pinned icon when `Show Most Visited` is turned off

### Fixes🐛

- Fixed the issue where previously displayed Most Visited items were not removed after
  turning off `Show Most Visited`
- Fixed the issue of high CPU usage during window resizing
- Fixed an issue where wallpapers would change on other clients due to cloud sync
  > Since local images are limited by storage size and online images are restricted by
  > permissions, wallpapers cannot be synced, so wallpaper-related data will not be synced

## 2.2.2 (Jul 10, 2025)

### Optimization⚡️

- Adjusted background image loading timing to minimize visibility of the loading process

### Fixes🐛

- Fixed a flickering issue that occurred during each load when the background mask was enabled

## 2.2.1 (Jul 07, 2025)

### Fixes🐛

- Fixed an issue where the local background selection box style was not applied

## 2.2.0 (Jul 07, 2025)

### Features✨

- Added toggle for switching between day and night mask colors.
- Added reminder for items that do not support cloud synchronization.
- Implemented cloud synchronization for settings and Quick Links. The following features
  do not support synchronization:
  - Local or online background images
  - Most visited sites (including ignored sites)
  - Dark mode and system-following status, etc.

### Optimization⚡️

- Refactored a large amount of code.
- Updated and completed translations.

### Fixes🐛

- Fixed the issue where the background mask color did not take effect.
- Fixed the issue where the default font did not apply for English systems.
- Fixed the issue where Element components always used zhCn for i18n.
- Prevented the description of quote switch from being too long in English environments.

## 2.1.0 (Jun 07, 2025)

### Optimization⚡️

- Set the clock font to monospace for improved visual appearance.
- Adjusted font selection order to enhance aesthetics.
- When manually adding a link, pressing Enter now submits it to improve user experience.
- Reduced background opacity of the pin icon on pinned links to improve visual
  appearance.
- Adjusted CSS order and removed component restrictions to reduce extension size.
- Refactored most of the JS and some CSS to improve performance.
  - Fixed bugs related to configuration upgrades.
  - Replaced axios with fetch API to reduce size.
  - Implemented background change animations with new syntax.
  - Fixed spelling errors.
  - Thanks to Copilot for assistance.

### Fixes🐛

- Fixed an issue where Latin text for some Linux users was falling back to emoji fonts.

### Others🙈

- Refactored code to improve readability.

## 2.0.0 (Mar 20, 2025)

**Important**: Major version upgrade, please carefully read the following changelog.

### Known Issues❗

- Some Windows devices may experience a freeze on startup when setting the
  Chromium-based browser’s homepage. The solution can be found in the
  [README](/README.md#已知问题).

### Features✨

- Optimized performance to improve opening speed and avoid lag in certain situations.
- Pinned links can now be reordered by dragging.
- Refactored the layout style of the Quick Links area for better compatibility.
  Due to this refactoring, some existing settings may have been reset.
  We apologize for any inconvenience.
- Refactored configuration storage and internal version iterations.
  Due to this, some existing settings may be misaligned during configuration upgrades.
  We apologize for any inconvenience.
- Added options for “using white font in light mode for Quick Links” and “icon spacing”.
  The original “icon width” setting has been changed to “icon size”.
- "Adjust the page's responsive styles to prevent misalignment when shrinking the browser,
  thus supporting use on narrow-screen devices
  (unfortunately, Firefox mobile add-ons cannot replace the new tab page).
- Default search engine is now Bing.

### Fixes🐛

- Fixed an issue where the search box could not lose focus by clicking the original
  Quick Links area after expanding.
- Applied clock font settings to the quote to improve
  page appearance in dark mode.
- Fixed an issue where clicks on some areas of the quick launch submenu did not work.
- Fix auto focus search box not working (unfortunately Chrome prioritizes address bar).

## 1.8.1 (Mar 05, 2025)

### Fixes🐛

- Fixed the issue that background color does not follow system (or browser)
  when JS is not loaded
  ([#19](https://github.com/Redlnn/lemon-new-tab/issues/19))
- Fixed the logic and animation issues of "Dark mode" and "Follow system" switch

## 1.8.0 (Jan 05, 2025)

### Features✨

- You can now use online image APIs as wallpaper.
- Added a toggle for dark clock font.

## 1.7.0 (Dec 17, 2024)

### Features✨

- **Updated default theme colors and icons.**
- Improved translation for zh_tw.
- Added transition effects when switching background types. However,
  users with slow internet or low-performance devices may still notice
  the new background image appearing abruptly.
- Enhanced the display effect for solid color backgrounds
  (when the background type is set to "None").
  - Clock font color now inverts on solid color backgrounds.
  - The search box background is now static pure white with an added outline.
  - Added the option to disable shadows for the clock, search box, and Quick Links area.

### Improvements⚡️

- Adjusted the timing of background loading to avoid freezing the page
  when fetching the background.
- Standardized animation durations for a smoother experience.
- Did not display the container for the quote when it was unavailable.
- Show error message when failing to get Bing wallpaper.

### Fixes🐛

- Fixed the issue where wallpaper preview did not display after switching wallpaper types multiple times in the settings page.

## 1.6.1 (Dec 12, 2024)

### Features✨

- Now the search box can automatically focus when opening the new tab (disabled by default).

### Fixes🐛

- Fixed the issue where the Quick Start area would flicker when loading the new tab page.
- Optimized the style of the "Add New Link" button by reducing its opacity
  when the mouse is not hovering over it.

## 1.6.0 (Oct 09, 2024)

### Features✨

- Added support for customizing icons when adding pinned access.
- You can now open the changelog again via the right-click settings button.
- Improved visual experience when the color mode is set to follow the system.
- Updated the default theme color and optimized the appearance of some components.

### Fixes🐛

- Fixed the issue where the browser would redirect Bing to the national region.
  > To restore non-national region access, you need to clear the \*.bing.com
  > cookies in your browser.
- Reduced CPU usage
- Moved the settings initialization phase earlier to avoid seeing the default settings state when opening a new tab.

## 1.5.4 (Sep 18, 2024)

### Features✨

- Added support for displaying the date and Chinese lunar calendar.
- Brand new settings window and changelog window.
- Using <www.bing.com> instead of cn.bing.com to avoid redirection when using Bing.
- Now you can change the background mask color.
- Now you can disable the background of the Quick Links area.
- Optimized the position of the search bar after closing the Quick Links area.
- **Firefox**: Now supports setting it as the homepage
  ([#12](https://github.com/Redlnn/lemon-new-tab/issues/12)).

### Fixes🐛

- Now the search engine dropdown in the settings page can display the full name of Google.
- Fixed the issue where the background blur was set to a fixed value
  when focusing the search bar.
- Fixed the issue of browser freezing, high CPU usage,
  and memory leaks when using local images as backgrounds.

## 1.5.3 (Sep 07, 2024)

### Features✨

- Partial refactor to support Firefox browser.
- Supports caching of Bing's daily image.
- Added transition animation for local backgrounds or cached Bing wallpapers.
- Optimized the display of the 12-hour clock format.
- Internationalization support.

### Fixes🐛

- Fixed the issue where unpinning did not take effect.
- Fixed the issue where frequently visited sites could not be deleted
  ([#8](https://github.com/Redlnn/lemon-new-tab/issues/8)).
- Fixed the issue where the "Enable Most Visited" switch did not work.
- Fixed the issue where duplicate links appeared after hiding most visited.
- Hid Chrome-specific hints in Firefox browser.
- Fixed the issue where search suggestion API candidates and icons could not be displayed.
- Remove Herobrine

> For earlier update logs, please refer to the commit history
