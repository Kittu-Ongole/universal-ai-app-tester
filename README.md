# Universal AI App Tester (UAAT)

A free-first, phone-friendly workspace for planning and running cross-platform application tests.

## Goals
- Web, Android, and iOS test planning from one dashboard.
- AI-assisted test-case drafting through a secure server-side provider adapter.
- Automated and human-approved workflows.
- Screenshots, logs, and clear test reports.
- Cloud runners instead of heavy local emulators, so the dashboard can be used from Android.

## Platform limits
- Web automation: Playwright.
- Android automation: Maestro or Appium on compatible hosted runners.
- iOS simulator automation requires macOS and Xcode.
- Free tiers and device availability vary; unlimited real-device testing is not guaranteed.

## Security
Never commit API keys, access tokens, passwords, or private test data. Store credentials in server-side environment variables or GitHub Actions Secrets. Treat AI-generated steps as untrusted until reviewed. Destructive actions require explicit approval.

## Project status
Starter foundation. Device-provider adapters and AI execution will be added in later stages.

## License
MIT
