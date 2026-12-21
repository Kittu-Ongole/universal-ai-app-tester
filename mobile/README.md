# Mobile test runners

## Android
Use Maestro or Appium on a compatible Android emulator, physical device, or hosted device farm. Provide the app artifact and runner credentials through protected CI secrets.

## iOS
iOS simulator tests require macOS and Xcode. Physical iOS testing requires a supported device provider and signing configuration. Linux-hosted GitHub runners cannot run iOS Simulator tests.

The workflows are manual-dispatch templates and remain disabled until the repository owner supplies valid runner configuration and app artifacts.