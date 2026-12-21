# Universal AI App Tester (UAAT)

A phone-friendly workspace for drafting and reviewing app tests across web, Android and iOS.

## Current capabilities
- Responsive React + TypeScript dashboard with a starter test library, platform filters and browser-local workspace persistence.
- Exportable JSON draft reports that explicitly mark every test as `not-executed` until a real runner is connected.
- Express API with health check and AI-assisted test-plan generation (Google Gemini API key stays server-side; default model is `gemini-3.8-flash`, configurable through `GOOGLE_AI_MODEL`; the server uses Google's stateless Interactions API).
- Built-in fallback test plan when no AI key is configured.
- Playwright dashboard E2E test setup and GitHub Actions CI workflow.
- Starter Maestro flow and manual Android/iOS runner workflow templates.

## Deployment and secrets
- Deploy the Node.js server and Vite build together using `npm run build` followed by `npm start`; the Express server serves the built UI and API from one origin.
- Add `GOOGLE_AI_API_KEY` only in the hosting provider's server-side environment/secrets settings. Never add it to browser variables such as `VITE_*`, commit it, or send it in chat. Keep the deployment behind host-level authentication until app-level user authentication and abuse controls are implemented.
- The default model is `gemini-3.8-flash`, selected as the cost-conscious starting option; API quota, billing, and model availability depend on the Google project and region. Verify model access and quota before production use; do not assume unlimited free usage.
- Deployment secrets are added only after choosing a host, confirming the service is private/authenticated, and completing the security checklist.

## Reproducible dependencies
- The repository includes a manual GitHub Actions workflow named **Refresh dependency lockfile**. Run it from Actions → Refresh dependency lockfile → Run workflow.
- It generates `package-lock.json`, verifies a clean `npm ci` install, and commits the lockfile only when it changes.
- The lockfile is now committed on `main`. CI requires it and uses `npm ci` for reproducible installs.
- The **CI** workflow can be run automatically on pushes/pull requests or manually from Actions → CI → Run workflow.

## Run locally
1. Install Node.js 22+ and dependencies: `npm ci`.
2. Copy `.env.example` to `.env` and optionally set `GOOGLE_AI_API_KEY` and `GOOGLE_AI_MODEL=gemini-3.8-flash`.
3. Start the API: `npm run dev:api`.
4. In another terminal start the UI: `npm run dev`.
5. Run checks: `npm run build`, `npm run test:unit`, and `npm run test:e2e` (Playwright Chromium required).

## Mobile runner limits
- Android UI tests need an APK plus a configured Maestro/Appium emulator, physical device or hosted device runner.
- iOS Simulator tests need macOS and Xcode. Physical iOS testing needs an approved device provider and signing configuration.
- The included mobile workflows are starter templates, not turnkey cloud-device integrations. Configure and secure a runner before use.
- No provider guarantees unlimited free real-device coverage.

## Security
- Never commit API keys, tokens, signing credentials or private test data.
- Keep the deployment behind host-level authentication until app-level user authentication is implemented. The included in-memory rate limiter is only a basic single-process safeguard. Behind a reverse proxy, configure proxy trust carefully and add a distributed limiter before public use.
- AI-generated tests are untrusted drafts. Review before execution. No remote website execution endpoint is exposed in this build.

## Project status
Early functional prototype. AI test-plan drafting and browser-local draft storage/export are implemented; full browser automation, screenshot capture and remote website execution are not production-ready. Full browser automation, authenticated multi-user service, Android/iOS cloud-device orchestration, screenshot/report storage and production security are not yet complete.

## License
MIT
