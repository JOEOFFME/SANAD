const stripTrailingSlash = (value: string): string => value.replace(/\/$/, "");

export const API_BASE_URL = stripTrailingSlash(
  process.env.NEXT_PUBLIC_API_URL ?? "/api",
);
