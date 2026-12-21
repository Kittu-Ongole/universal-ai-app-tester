# UAAT architecture and current limits

- React/Vite dashboard: planning, filtering, approval UX.
- Express API: health, safe test-plan generation, opt-in read-only web checks.
- Gemini: optional server-side plan generation; requires a user-owned API key and provider quota.
- Playwright: browser test framework; starter dashboard E2E tests run in CI.
- Android: Maestro adapter documentation and a starter flow; requires app-specific IDs and a configured runner.
- iOS: macOS/Xcode workflow template; requires an Xcode project and signing/device configuration.

## Security boundary
Never expose AI or device-farm secrets to browser code. The current sample URL validator blocks common private host patterns but is not sufficient protection against DNS rebinding or all IPv6/private-address cases. Before public deployment, add DNS resolution validation at connection time, strict egress controls, authentication, rate limits, per-user authorization, audit logs and secure secret storage.

## Free-tier expectations
The dashboard and CI templates can be used without paid device-farm access. AI usage depends on the selected provider's current quotas. iOS simulator requires macOS. Real-device coverage is constrained by provider plans and available hardware.