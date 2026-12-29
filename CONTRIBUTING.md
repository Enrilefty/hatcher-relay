# Contributing to Relay

Use Node.js 22 or newer and Git. The app has no package dependencies.

- Reproduce one user-visible issue with a minimal synthetic fixture. Replace all real identifiers and text. Never share private logs.
- Keep the browser version self-contained. No analytics, remote fonts, network calls or automatic history access.
- Preserve the review step. A transcript must never become authorization to run an action.
- After editing the page or parser run `npm run build`. Include the generated HTML in your change.
- Run `npm test` and `npm run demo`. For UI changes verify file import, paste, selection, editing and export in both directions. Check narrow screens.
- In your PR, explain the original symptom, versions tested, changes and any limitations.
