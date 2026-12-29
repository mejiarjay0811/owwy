# Publishing Owwy to Google Play and the App Store

Owwy is sold as a **paid app**: the store takes ₱199 before the download. That
is a store setting, not a feature — there is no billing code in Owwy, nothing
to unlock, and no purchase to restore. Everyone who has the app has all of it.

> The web version at `owwy-app.vercel.app` stays free and installable from the
> browser. Both being true at once is fine, and the in-app page at `/get/`
> says so rather than pretending the web one is a trial.

---

## What is already done

| | |
|---|---|
| `android/` project | Generated, builds, Owwy's icons in every density |
| `ios/` project | Generated. **Cannot be built on Windows** — see below |
| App id | `app.owwy.budget` (both platforms) |
| Version | `1.0.0` in all four places that carry it — `package.json`, `lib/app-info.ts`, `android/app/build.gradle`, and `MARKETING_VERSION` in the Xcode project (both build configurations). `tests/release.test.ts` fails if they ever disagree |
| Build numbers | `versionCode 1` on Android, `CURRENT_PROJECT_VERSION 1` on iOS — each must go **up** for every upload, and they count separately |
| Launcher, adaptive and notification icons | `node scripts/native-icons.mjs`, drawn from `public/icons/app-icon-1024.png` |
| Release signing | Wired to `android/keystore.properties`, which is gitignored |
| Cloud backup | **Off.** Android would otherwise copy the whole financial history to the user's Drive, which contradicts the one promise Owwy makes |
| iOS privacy manifest | `ios/App/App/PrivacyInfo.xcprivacy`, already in the App target's Resources. Declares the one required-reason API Owwy reaches (file timestamps, `C617.1`) and that it collects nothing and tracks nobody |
| Camera purpose string | `NSCameraUsageDescription` in `Info.plist`. The receipt reader opens the camera, and iOS kills an app that asks without one |
| Landscape | Declared on both platforms and audited at 852x393 and 1194x834 — no overflow, so a reviewer turning the device sideways finds a working app |

```bash
npm run cap:sync        # build the web app and copy it into both projects
npm run cap:android     # sync, then open Android Studio
```

## What only you can do

Neither store can be set up from here. Both need an account in your name, a
payment profile, and acceptance of terms — and the iOS build needs hardware
this machine does not have.

### Google Play — the one you can do today

1. **Developer account** — US$25, once, at [play.google.com/console](https://play.google.com/console). Expect identity verification; allow a few days.
2. **Payments profile** — required to charge for anything. Google Play supports sellers in the Philippines; you will need bank details and a tax form.
3. **Create the app**, then **set it to Paid before you publish anything.**
   > A free app can never be made paid afterwards. If you publish Owwy free
   > and change your mind, the only route is a new listing with a new app id.
4. **Price it** at ₱199 in Play Console → Monetise → Paid app. Play shows the price inclusive of local tax and handles conversion for other countries.
5. **Make a keystore** and keep it somewhere you will still have in five years. Losing it means you can never update your own app:
   ```bash
   keytool -genkey -v -keystore owwy-release.jks -keyalg RSA -keysize 2048 -validity 10000 -alias owwy
   ```
   Copy `android/keystore.properties.example` to `android/keystore.properties` and fill it in.
6. **Build the bundle** — Android Studio → Build → Generate Signed App Bundle, or:
   ```bash
   cd android && ./gradlew bundleRelease
   ```
   The file lands at `android/app/build/outputs/bundle/release/app-release.aab`.
7. **Store listing** — needs a 512×512 icon, a 1024×500 feature graphic, at least two phone screenshots, a short and full description, and a **privacy policy URL**. Owwy's is at `/privacy/` on the site; point Play at the public URL.
8. **Data safety form** — answer it honestly and it is short: Owwy collects nothing, shares nothing, and has no account. The one thing to declare is that if the user adds their own AI key, the questions they ask are sent to the service they chose.
9. **Content rating** questionnaire, target audience, and ads declaration (**no ads**).
10. Internal testing track first. Paid apps cannot be bought by the developer account that owns them, so use a second Google account on a test device, added as a licence tester.

### App Store — needs a Mac

1. **Apple Developer Program** — US$99 a year.
2. **A Mac with Xcode.** There is no supported way to build, sign or upload an iOS app from Windows. The `ios/` project in this repo is ready; it needs to be opened on a Mac. The usual options are borrowing one, a rented Mac in the cloud (MacStadium, MacinCloud), or a CI runner with macOS (Codemagic, Bitrise, GitHub Actions `macos-latest`).
3. On the Mac: `npm install && npm run cap:sync && npx cap open ios`, set the team and bundle id, then Product → Archive → Distribute.
4. **Price** — Apple sells from a fixed list of price points. ₱199 exists on the Philippine tier list; the store picks the matching tier in every other currency.
5. **App Privacy** answers mirror Play's: no collection, no tracking, no third-party SDKs.
6. **Screenshots.** The project is universal (`TARGETED_DEVICE_FAMILY = "1,2"`), so App Store Connect asks for
   **iPad screenshots as well as iPhone**. Apple's required sizes, checked against its own specification page
   rather than the folklore — the required iPhone is the *medium* Dynamic Island display, not the biggest one:

   | Set | Portrait pixels | When |
   |---|---|---|
   | iPhone, Dynamic Island **medium** (15/16/17, 14 Pro) | `1179 × 2556` or `1206 × 2622` | Always required |
   | iPad **13-inch** | `2064 × 2752` or `2048 × 2732` | Required because the app runs on iPad |

   Upload the largest you have and App Store Connect scales the rest down, so those two sets are enough. No
   alpha channel, no transparency — a PNG with transparency is rejected. Dropping iPad support would avoid the
   second set, but Owwy's layout already works there, so it would be giving something up for nothing.

   > From **April 2027**, apps built against the iOS 27.1 SDK or later also need iPhone Duo screenshots
   > (`1398 × 2034` outer, `2007 × 2853` inner). Not a concern for the first release.
7. **Export compliance — decide this before the first upload.** Apple asks whether the app uses non-exempt encryption. The facts: Owwy uses **AES-GCM-256 through WebCrypto** (`lib/security/secrets.ts`) for one purpose — encrypting a BYO AI key at rest on the user's own device. Local protection of the user's own data is generally read as exempt, and `ITSAppUsesNonExemptEncryption` is deliberately **not** set in `Info.plist` so nobody answers this question by accident. It is an export declaration with legal weight: answer it yourself, or have someone qualified answer it, rather than letting a default stand.
8. Apple reviews by hand. Three things they ask about for an app like this:
   - *What does it do without an account?* Everything — say so in the review notes. Guideline 5.1.1(v) asks apps not to demand a login they don't need, which Owwy doesn't.
   - *Is there anything to buy inside?* No. Guideline 3.1.1 only bites when an app unlocks something; Owwy unlocks nothing, which is the simplest position there is.
   - *Is this just a website in a wrapper?* Guideline 4.2 asks for "features, content, and UI that elevate it beyond a repackaged website". Owwy's answer is that it works with the network off, reads receipts on-device, and uses the system's haptics, notifications, share sheet and file storage. Worth putting in the review notes rather than waiting to be asked.

---

## Before you upload either one

- [ ] **Have the privacy policy and terms read by a lawyer.** They are written in plain language and describe what Owwy actually does, but they have not been reviewed by anyone qualified, and both stores require a policy you stand behind.
- [ ] Replace `owwy-app.vercel.app` / `owwy-site.vercel.app` with the real domain (`site/README.md` lists every place).
- [ ] Put the live store URLs into `STORE_LINKS` in `lib/premium/index.ts`. That one edit is the whole
      change: `/get/` reads it and swaps "Not on the stores yet" for buy buttons. Setting only one of the two
      is expected — the stores rarely go live on the same day — and the page then shows that store's button
      with "Coming to the <other> as well." underneath. No other file mentions the store links.
- [ ] Bump the version in all four files above, and raise `versionCode` / `CURRENT_PROJECT_VERSION`.
      `npx vitest run tests/release.test.ts` catches a file you missed; it cannot catch a build number you
      forgot to raise, because only the store knows what you last uploaded.
- [ ] Check the app runs from the bundle, not a dev server: `npm run cap:sync` then run the release build on a real device with aeroplane mode on. Everything should work, the receipt reader included.

## Things worth deciding, not defaults

- **`FLAG_SECURE`** would stop Android screenshotting the app and hide it from the recents thumbnail. Good for a finance app on a shared phone, irritating if the user wants to screenshot a chart. It is off; turn it on in `MainActivity` if you want it.
- **Play's "Paid app" vs free with in-app purchase.** Paid is simpler and matches "one payment": no billing library, no restore flow, no entitlement bugs. The trade is that nobody can try it first — which the free web version answers.
