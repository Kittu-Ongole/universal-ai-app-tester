export type SupportedPlatform = "Web" | "Android" | "iOS";

export function normalizePlatform(value: unknown): SupportedPlatform | null {
  if (typeof value !== "string") return null;
  switch (value.trim().toLowerCase()) {
    case "web": return "Web";
    case "android": return "Android";
    case "ios": return "iOS";
    default: return null;
  }
}

export function toDatabasePlatform(value: SupportedPlatform): "web" | "android" | "ios" {
  switch (value) {
    case "Web": return "web";
    case "Android": return "android";
    case "iOS": return "ios";
  }
}
