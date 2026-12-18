# Moodys

React + Vite + Capacitor (Android). Local-first: all data stays on the device (localStorage), export/import is a JSON file.

Built with the Synapse Assetico web assets: Liquid Glass (`src/glass.jsx`), motion (`src/fx.js`), haptics (`src/haptics.js`, `android-native/`), icons (`src/Icon.jsx`), Allo font (OFL).

## 1.6.1 (includes 1.6.0 work)

Performance
- Glass filters and displacement maps are shared by size/settings and cached; maps are drawn at a capped resolution; one displacement pass when chromatic aberration is off.
- Adaptive-luminance sampling waits for scrolling to settle, pauses when hidden or covered, and no longer polls every 1.2 s.
- Screens under an open screen are no longer painted or focusable once the transition ends.
- Mood flower is painted directly instead of re-rendering the page every frame; Zen timer re-renders once per second.
- Storage writes are batched (one write per burst, flushed when the app is hidden); store no longer writes inside a state updater.
- Long lists skip off-screen rows (`content-visibility`), stagger animation limited to first rows.
- Cached period bounds; memoized calendar marks and translator.

Guidelines (Synapse Liquid Glass usage, haptics, accessibility)
- Visual effects setting (Full / Simple, Full by default); reduced transparency skips filters entirely.
- Reduced motion: no spring overshoot, no rubber-band.
- Magnetic travel capped at 6 dp; calendar days fire `select` haptic, deletes `warning`.
- Missing root view-transition keyframes added.
- 44 px touch targets (hit area only), localized control labels, calendar days announce what was recorded.
- Deleting an item can be undone; a failed save shows a message with Retry instead of failing silently.
- Unsent text in new diary/habit/task is kept as a draft.
- Theme applied before first paint; `font-display: swap`.

Interaction pass (1.6.0)
- Tab bar: the pressed lens is taller than the bar; the static highlight fades out while it is shown (no double highlight); labels turn blue only inside the highlight (a half-covered icon is half blue).
- Labels crossfade with blur (Edit/Done, Start/Stop, Save/Saved, day/week/month values); text pills resize to fit; the segmented control has a sliding selection.
- Do: the plus popover grows out of the button as a liquid shape (circle to squircle, redrawn every frame); pull the plus down to open it and release over a row to pick.
- Liquid glass toggle (white thumb at rest, lens while held or dragged, draggable).
- True squircles everywhere (clip-path superellipse + matching rim): radius 24 for cards, sheets and the popover (same as the 48 px round buttons), 18 for inputs and toasts (same as the 36 px ones).
- Glass buttons use touch-action: none, and a held Summary card locks page scroll.
- Steps now shows the Coming Soon page.

1.6.1 fixes (found by running the app in headless Chromium, not just building it)
- Glass refraction was silently switched off by a "low-end device" check; removed (Simple mode is opt-in only).
- Popover crashed the app on open (it never received its element); fixed.
- Popover measured its height before the rows laid out, so its bottom corners were off-screen; it now follows its real size.
- Popover button position uses the layout box, so a pressed (squashed) plus no longer shrinks the start shape; closing ends as soon as it is back on the button.
- Rows inside popovers and sheets are not skipped by content-visibility.
- Popover and sheet use a more opaque surface so content behind does not clutter the rows.
Verified in Chromium: lens height and single highlight, blue-only-inside-highlight clip, Edit/Done width + blur morph, sliding segmented control, squircle clip on cards/inputs/sheet/popover, pull-down-to-pick, toggle tap/drag, Steps -> Coming Soon, no page scroll when dragging from a glass button.

## 1.7.0
- Navbar: the highlight morphs from the static pill into the glass lens (same shape grows, no fade) and back; blue labels are clipped to the glass highlight; the lens has no blur at all.
- Add menu (+ on Do): the button detaches as a droplet, floats to the middle of the menu, then expands into the squircle menu; closing runs it backwards. Contents are an expandable menu with nested disclosure sections (Mind > State of Mind, Zen > 1/3/5/10 min; Plan > habit, task; Diary). Pull the + down and release over an entry to choose it. Choosing closes the menu, then opens the screen (Zen opens with the chosen length).
- Do: the bento fills the page (5 tiles, no empty cells).
- Glass: every glass control is magnetic (big surfaces such as sheets, the menu and the bar are not); new Glass blur setting (Off / Low / Medium / High) in Settings; the navbar lens ignores it.
- Finished animations are kept as they ended (no re-applying end styles; the lens is rebuilt at the same blur it replaces, so nothing pops).
- Grip: holding a button, switch, slider or input no longer pulls the page (rubber-band is off for them; inputs use touch-action none, textareas contain their scroll).
- Shared transitions: the screen underneath now follows the incoming one (parallax) instead of shrinking in place.
- Motion everywhere: tab pages slide/blur in from their side, list items glide to new positions (reorder, insert, remove), deleted rows and removed cards collapse out, toast leaves the way it came, disclosure sections open with an animated height.

## 1.8.0
- Motion is liquid, not jelly: one short recoil (damping 0.6-0.72), then still. The navbar pill and lens settle in about 0.3 s (0.35 s budget); the static highlight has the same recoil. Springs take a settle time (`makeSpring(..., { T: 0.35 })`). Overshooting easing curves were replaced by `--liquid`.
- Mood is a full-screen modal (the app behind it zooms out, the modal zooms down onto the screen) with three slides: mood (five distinct layered shapes with their own colours, morphing into each other, no rotation), an optional description and optional impact chips. Continue works with the optional slides empty. The mood history page is still under Browse.
- Removed: hold-a-card-to-preview, and the "release to pick" text.
- Add menu: shows three rows by default (Mind, Plan, Diary); expanded sections can grow over the navbar.
- Blur setting "Off" is now "Clear": still a glass (refraction, rim, tint), only without blur.
- Refraction height defaults to 37.5% of the maximum for every glass element (an explicit `hf`/`h` still overrides).
- Animated splash (mood shape runs through the five moods, wordmark blurs in, zooms away over the app).
- Google sign-in (optional, native only): Settings > Account. Needs a Web OAuth client ID: add the repo secret `GOOGLE_WEB_CLIENT_ID`, and in Google Cloud also create an Android OAuth client for package `com.synapse.moodys` with the SHA-1 of the signing key. Uses `@capgo/capacitor-social-login` (installed by the workflow, not required to build). Only the profile (name, email, photo) is kept, on the device.
- Performance: no layout reads per animation frame in the navbar and the menu (cached), idle luminance sampling only while the user is interacting, small controls skip luminance sampling. Measured in Chromium: style recalculations during navbar drag 193 -> 97, menu open/close 127 -> 73, scroll 112 -> 61, idle script time ~0.
- Fixed: the slider track had a broken CSS selector (`[dir=rtl] [dir=rtl] .gs`) and never rendered.

## 1.9.0
- Blur: removed where it was not needed. Small controls are perfectly clear; only large surfaces (bar, sheets, menu) blur, and the blur is now dual Kawase (5-tap down / 8-tap up kernels built from sparse feConvolveMatrix passes, edgeMode=duplicate) instead of Gaussian. Setting: Clear / Low / Medium / High (Clear is still glass, just without blur). Filter-blur on page, row, toast and modal animations was removed.
- Popover follows `src/popover.json` (scale 0.92 -> 1 on a spring of 350 ms / damping 0.85, opacity over 220 ms, content after 80 ms, background scale 0.97 + opacity 0.65, 240 ms reverse-origin dismissal, interruptible). The glass is live the whole time (rebuilt per frame while it resizes) and the menu is magnetic (magnetic effects now use translate/scale so they no longer fight element animations).
- Add menu: three parents (Mind, Plan, Diary). Opening a parent replaces the list with its options (other parents are removed) and the menu resizes on a spring, keeping its radius. Pull-down: hovering a parent for 0.4 s, or releasing on it, opens it; releasing over an option picks it (this is the "unable to release-pick" fix, parents used to be unpickable).
- Do is the shortcut screen: + adds, the rest is a history of cards (Zen 3 min 4:37 PM, State of Mind Pleasant 5:21 PM, Diary ...), grouped by day.
- Summary is a 4 x 6 grid. Every card can be resized to any size from 1x1 to 4x6 (drag the corner handle in edit mode, or arrow keys on the handle), reordered by dragging, removed with the badge. Content adapts to the size (value only at 1x1, period control and mood shape when larger, mini calendar, full calendar at 3x4+).
- Navbar: more compact, continuous-curvature (squircle) pill and highlight. Holding keeps the pill where it was grabbed (no re-centering). Tapping pops the glass at the start of the motion, the glass carries the pill, and when it arrives it settles back into the static pill with a landing recoil (static pill recoil too).
- Zen: any length from 1 to 60 minutes (slider and -/+), screen centred.
- Rubber banding: touch listeners are passive (a non-passive touchmove made every scroll wait on the main thread), writes are one per frame on the compositor, release uses the same liquid spring.

## 1.9.1
- Build safety: the Google sign-in native plugin used to be installed on every build. It is now opt-in (only when the repo secret `GOOGLE_WEB_CLIENT_ID` is set) and if Gradle fails with it the workflow rebuilds without it, so it can never stop an APK from being produced. `Capacitor.isPluginAvailable('SocialLogin')` gates the UI.
- You can always tell which build is running: the version and build number show on the splash and at the bottom of Settings (`Moodys v1.9.1 (13)`), injected from package.json by vite.config.js.
- If rendering ever throws, an error screen shows the message and the build stamp (with Reload / Reset app data) instead of a blank screen.
- Saved data with holes (null entries, missing fields, unknown card keys) is cleaned on load and can no longer crash the app.
- Rubber banding: while the page is being pulled, small glass controls temporarily drop their lens filter (`html[data-rb]`).
- Everything from 1.8.0 and 1.9.0 is included and was re-verified on a minified production bundle.

## 1.9.2
- Shapes: every surface uses one G2 corner family with a consistent 75 px radius (clamped to what fits: small controls become circles/pills). Rounded rectangles use the Bezier/arc/Bezier continuous corner; pills use a clothoid cap (curvature ramps up into a circular tip, so it still reads as a pill, not a squircle).
- Navbar: G2 pill, a little darker; the glass pops in during the move, is gone (static pill) as it arrives, and the landing recoil happens once. Holding keeps the pill where it was grabbed.
- Popover (popover.json updated): pop out of the button with a recoil, return with a recoil, no background zoom. Two parents + one standalone option; opening a parent shows only its options (no back button) and the menu resizes. Hold and release: release over an option to pick, drag out of the menu and release to cancel; highlight is white 15%; the menu is magnetic while held; no hold-timer (picking happens on release).
- State of Mind is a fullscreen modal from Browse, Do and the menu; the shape follows the finger continuously and clicks into place with a haptic on release. Five new shapes (star, rounded star, circle, five-clove flower, sakura), each three glass layers (outer faded, inner most radiant). The shortcut row is gone; History is a button in the modal.
- Calendar: a tapped day opens a floating panel that grows out of the date while the date and the calendar stay put (no shared-element transition). Summary calendar rebuilt: month grid that fills any card size (week strip for wide short cards, date tile for 1x1).
- Summary: edit mode shows the 24 available 4x6 slots; numbers sit under the header (no more bottom-dragged value jumping on tap); controls sit inside the rounded corners.
- Navigation has no animation (no screen transitions, no tab slide). The back-gesture blink came from a stale "covered" timer hiding Browse under the sliding screen; that mechanism is gone.
- Language is its own screen. Rubber banding: the pull is measured from where the finger crosses the end of the content (it used to start with a ~50 px jump).
- No blur in any transition.

## 1.9.3
- Corners: 35 px radius (was 75), with eased curvature ramps.
- Summary edit mode: slots are rounded cells, not ovals, and the grid keeps room for all six rows so they no longer overlap "Add a card".
- Segmented control labels are centred.
- Navbar: the glass morphs back into the static pill on its own spring, also after very short moves.
- Add menu: the plus button itself grows into the menu and returns to it, with a recoil.

## 1.9.4
- Long unbroken text wraps in lists; 1x1 and narrow Summary cards no longer clip.
- Menu and sheet have a visible edge in light theme; the slider fill no longer lags the finger.
- The APK version is read from package.json.

## 1.9.5
- Navbar: any drag picks up the highlight, it stretches more with speed and rubber-bands past the ends; true pill shape.
- Summary edit: slots and cards share one shape, covered slots are hidden, resizing is animated.
- Add menu: firmer jelly motion, the plus stays still, row highlight runs edge to edge.

## 1.9.6
- Tab bar rebuilt: one CSS pill in tab units, glass lens on press, rubber band, flick.
- Zen: rolling dial (1 2 3 4 5 10 15 20 30 40 50 60).
- State of mind: full modal sheet, drag to dismiss; shape glides between moods.
- Add menu: clip-path morph from circle to menu (no layout per frame).
- Magnetism: stretch along the pull, scaled by size (density).
- Bento layouts per size.

## 1.9.7
- Tab bar back to the glass-lens bar (1.9.5), with the highlight gliding to the finger instead of jumping.
- Add menu: one continuous outline follows the circle as it morphs into the menu.

## 1.9.8
- Tab highlight is a true capsule in both states (the glass lens was a squircle); it grows 56 -> 78 px like the kit reference, stays inside the bar, and the bar leans at the ends.

## 1.9.9
- Tab highlight keeps its pill ratio: speed stretch cut from 12% to 4% and the landing recoil scales both axes equally.

## 1.10.0
- G2 pill caps (curvature eases in and out); G2 outline on buttons, chips, slider fills, selection pills, week days.
- Tab bar 68 px, highlight 62 px with equal 3 px padding all round; pressed lens 82 px.
- Refraction height and amount 45% of max everywhere; chromatic aberration 0.2 -> 0.07.
