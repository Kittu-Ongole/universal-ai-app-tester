# Universal AI App Tester (UAAT)

A phone-friendly workspace for drafting and reviewing app tests across web, Android and iOS.

## Current capabilities
- Responsive React + TypeScript dashboard with a starter test library and platform filters.
- Express API with health check and AI-assisted test-plan generation (Google Gemini API key stays server-side; default model is `gemini-3.8-flash`, configurable through `GOOGLE_AI_MODEL`; the server uses Google's stateless Interactions API.
- Built-in fallback test plan when no AI key is configured.
- Playwright dashboard E2E test setup and GitHub Actions CI workflow.
- Starter Maestro flow and manual Android/iOS runner workflow templates.
- Explicit approval gate and hostname allowlist for the sample read-only web check endpoint.

## Run locally
1. Install Node.js 22+ and dependencies: `npm install`.
2. Copy `.env.example` to `.env` and optionally set `GOOGLE_AI_API_KEY` and `GOOGLE_AI_MODEL=gemini-3.8-flash`.
3. Start the API: `npm run dev:api`.
4. In another terminal start the UI: `npm run dev`.
5. Run checks: `npm run build` and `npm run test:e2e` (Playwright Chromium required).

## Mobile runner limits
- Android UI tests need an APK plus a configured Maestro/Appium emulator, physical device or hosted device runner.
- iOS Simulator tests need macOS and Xcode. Physical iOS testing needs an approved device provider and signing configuration.
- The included mobile workflows are starter templates, not turnkey cloud-device integrations. Configure and secure a runner before use.
- No provider guarantees unlimited free real-device coverage.

## Security
- Never commit API keys, tokens, signing credentials or private test data.
- Keep the API private until authentication, rate limiting, audit logs and deployment hardening are added.
- The sample read-only web check endpoint only accepts exact hostnames listed in `UAAT_ALLOWED_HOSTS`; redirects are not followed. Set this allowlist only to domains you own or have permission to test.
- AI-generated tests are untrusted drafts. Review before execution. The sample web check is not a full browser automation engine.

## Project status
Early functional prototype. AI test-plan drafting and a limited read-only web check are implemented. Full browser automation, authenticated multi-user service, Android/iOS cloud-device orchestration, screenshot/report storage and production security are not yet complete.

## License
MIT
