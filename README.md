# Outbound Lens

A Chrome extension (Manifest V3) that shows **what the page you're on sends about you, and to whom**.

- **Your data, even disguised.** Finds your email, phone and name in outgoing requests, including
  SHA-256 / SHA-1 / MD5 hashes (how ad pixels "match" you), base64, URL-encoding, and base64 blobs
  hidden inside payloads.
- **Keystroke leaks.** Flags text you typed that was sent *before* you pressed submit. Session-replay
  scripts do this.
- **Companies, not hostnames.** About 200 tracker domains are mapped to their owner and purpose
  (Advertising, Analytics, Session replay…), so `in.hotjar.com` shows up as "Hotjar · Session replay".

## Install (Chrome, Edge, Brave, Arc)
1. Unzip the folder.
2. Go to `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick the `outbound-lens` folder.
4. Pin the extension, open any site, then click the icon. A window opens for that tab.

Capture runs in the background for every tab. **Reload a page that was already open
before you installed the extension** so it's captured from the start.

## How the personal-data detection works
1. Under **My data** you can list your emails, phone numbers, names or anything else to watch for.
   This is saved only in this browser (`chrome.storage.local`).
2. The extension also notes what you type into fields on the page and when you submit. This is kept
   in session memory, wiped when the browser closes, and can be turned off under My data.
3. For each value it builds every form trackers commonly send: plain, URL-encoded, base64, and hashes
   of the normalised value (a lowercased email, a digits-only phone number, lowercased name parts).
4. Every outgoing request (URL, body, cookies, and base64 data inside them) is searched for those forms.
   A match on typed text that left before your submit click is flagged as **sent before you submitted**.

Even without My data, any email address that appears in a request is flagged.

## Everything else it shows
| Captured | How |
|---|---|
| Every request URL and its query parameters | `webRequest.onBeforeRequest` |
| POST/PUT bodies: form fields, url-encoded, JSON (pretty-printed), text, binary (hex), uploaded file names | `requestBody` |
| Cookies sent with each request | `onSendHeaders` + `extraHeaders` |
| Referer, Origin, User-Agent, client hints, Authorization, all headers | `onSendHeaders` |
| Beacons / pings (analytics `sendBeacon`) | request type `ping` |
| WebSocket and WebRTC data-channel messages | `send()` is wrapped in the page (`inject-main.js`) |

The window also shows totals, every server contacted (third-party ones highlighted),
filters (carries data / third-party / cookies / beacons / WebSocket), search,
"keep log on reload", and **Export JSON**.

## Privacy
Outbound Lens makes no network requests of its own: no analytics, no server, no remote code or fonts.
Captured traffic and typed text live in `chrome.storage.session`, in memory, cleared when the browser
closes. Your My data list lives in `chrome.storage.local` on your machine. Exports go only to your own
Downloads folder. **Treat exports as secrets**: they can contain passwords and login cookies.

## Limits worth knowing
- Detection only finds what it can recognise: salted hashes, encryption or custom encodings won't match.
- Bodies over 8 KB are truncated before scanning.
- "Before you submitted" relies on spotting a form submit, a submit-like button click or Enter; unusual
  custom UIs may be missed.
- The tracker list is hand-curated: unknown third parties show as their domain.
- Requests made by a page's **service worker** have no tab attached (`tabId = -1`), so they're skipped.
- **Streamed bodies** (`fetch` with a `ReadableStream`) aren't exposed to `webRequest`.
- WebSocket messages sent from **Web Workers** aren't hooked. Only those sent from page and iframe scripts are.
- "Third-party" uses a simple last-two-labels domain rule (with common `co.uk`-style handling), not the full Public Suffix List.
- A page could post fake socket messages into the log (it can see the hook). The HTTP capture can't be spoofed by the page.
- Everything stays local in `chrome.storage.session`, which is cleared when the browser closes. Up to 1000 entries per tab.

## Files
- `manifest.json`: permissions and scripts
- `background.js`: capture and per-tab log
- `inject-main.js`, `relay.js`: WebSocket/WebRTC hook and bridge to the extension
- `typing.js`: notes typed values and submits (for keystroke-leak detection)
- `detect.js`: builds hashed/encoded variants and scans requests for your data
- `trackers.js`: domain → company and category list
- `panel.html/.css/.js`: the window
- `fonts/`: Mona Sans by GitHub, bundled under the SIL Open Font License 1.1 (`fonts/OFL-MonaSans.txt`)
