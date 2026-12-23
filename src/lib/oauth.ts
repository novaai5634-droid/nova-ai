import { randomBytes } from "node:crypto";

export type ProviderId = "google" | "facebook" | "github";

export type OAuthProfile = { id: string; email: string | null; name: string | null };

type Provider = {
  id: ProviderId;
  label: string;
  authorize: string;
  scope: string;
  env: [string, string];
  token: (code: string, redirectUri: string, clientId: string, clientSecret: string) => Promise<string>;
  profile: (accessToken: string) => Promise<OAuthProfile>;
};

async function jsonFetch(url: string, init: RequestInit = {}) {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`oauth request failed (${res.status})`);
  return (await res.json()) as Record<string, unknown>;
}

const PROVIDERS: Record<ProviderId, Provider> = {
  google: {
    id: "google",
    label: "Google",
    authorize: "https://accounts.google.com/o/oauth2/v2/auth",
    scope: "openid email profile",
    env: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
    token: async (code, redirectUri, clientId, clientSecret) => {
      const body = new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      });
      const data = await jsonFetch("https://oauth2.googleapis.com/token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
      });
      const token = data.access_token;
      if (typeof token !== "string") throw new Error("missing access token");
      return token;
    },
    profile: async (accessToken) => {
      const data = await jsonFetch("https://openidconnect.googleapis.com/v1/userinfo", {
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      return {
        id: String(data.sub ?? ""),
        email: typeof data.email === "string" ? data.email : null,
        name: typeof data.name === "string" ? data.name : null,
      };
    },
  },

  facebook: {
    id: "facebook",
    label: "Facebook",
    authorize: "https://www.facebook.com/v21.0/dialog/oauth",
    scope: "email public_profile",
    env: ["FACEBOOK_APP_ID", "FACEBOOK_APP_SECRET"],
    token: async (code, redirectUri, clientId, clientSecret) => {
      const url = new URL("https://graph.facebook.com/v21.0/oauth/access_token");
      url.searchParams.set("client_id", clientId);
      url.searchParams.set("client_secret", clientSecret);
      url.searchParams.set("redirect_uri", redirectUri);
      url.searchParams.set("code", code);
      const data = await jsonFetch(url.toString());
      const token = data.access_token;
      if (typeof token !== "string") throw new Error("missing access token");
      return token;
    },
    profile: async (accessToken) => {
      const url = new URL("https://graph.facebook.com/me");
      url.searchParams.set("fields", "id,name,email");
      url.searchParams.set("access_token", accessToken);
      const data = await jsonFetch(url.toString());
      return {
        id: String(data.id ?? ""),
        email: typeof data.email === "string" ? data.email : null,
        name: typeof data.name === "string" ? data.name : null,
      };
    },
  },

  github: {
    id: "github",
    label: "GitHub",
    authorize: "https://github.com/login/oauth/authorize",
    scope: "read:user user:email",
    env: ["GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET"],
    token: async (code, redirectUri, clientId, clientSecret) => {
      const body = new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
      });
      const data = await jsonFetch("https://github.com/login/oauth/access_token", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
        body,
      });
      const token = data.access_token;
      if (typeof token !== "string") throw new Error("missing access token");
      return token;
    },
    profile: async (accessToken) => {
      const headers = { Authorization: `Bearer ${accessToken}`, Accept: "application/vnd.github+json" };
      const user = await jsonFetch("https://api.github.com/user", { headers });
      let email = typeof user.email === "string" ? user.email : null;
      if (!email) {
        const emails = (await jsonFetch("https://api.github.com/user/emails", { headers })) as unknown;
        if (Array.isArray(emails)) {
          const primary = emails.find(
            (item) => item && typeof item === "object" && (item as { primary?: boolean }).primary,
          ) as { email?: string; verified?: boolean } | undefined;
          if (primary?.email && primary.verified !== false) email = primary.email;
        }
      }
      return {
        id: String(user.id ?? ""),
        email,
        name: typeof user.name === "string" ? user.name : typeof user.login === "string" ? user.login : null,
      };
    },
  },
};

export function isProvider(value: string): value is ProviderId {
  return Object.prototype.hasOwnProperty.call(PROVIDERS, value);
}

export function credentials(id: ProviderId): { clientId: string; clientSecret: string } | null {
  const [idVar, secretVar] = PROVIDERS[id].env;
  const clientId = process.env[idVar] ?? "";
  const clientSecret = process.env[secretVar] ?? "";
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

export function isConfigured(id: ProviderId): boolean {
  return credentials(id) !== null;
}

export function configuredProviders(): ProviderId[] {
  return (Object.keys(PROVIDERS) as ProviderId[]).filter(isConfigured);
}

export function providerLabel(id: ProviderId): string {
  return PROVIDERS[id].label;
}

export function makeState(): string {
  return randomBytes(16).toString("hex");
}

export function authorizeUrl(id: ProviderId, redirectUri: string, state: string): string {
  const { clientId } = credentials(id)!;
  const url = new URL(PROVIDERS[id].authorize);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", PROVIDERS[id].scope);
  url.searchParams.set("state", state);
  if (id === "google") {
    url.searchParams.set("access_type", "online");
    url.searchParams.set("prompt", "select_account");
  }
  return url.toString();
}

export async function exchangeCode(id: ProviderId, code: string, redirectUri: string): Promise<string> {
  const { clientId, clientSecret } = credentials(id)!;
  return PROVIDERS[id].token(code, redirectUri, clientId, clientSecret);
}

export async function fetchProfile(id: ProviderId, accessToken: string): Promise<OAuthProfile> {
  return PROVIDERS[id].profile(accessToken);
}
