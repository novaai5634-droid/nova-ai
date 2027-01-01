const ERROR_KEYS: Record<string, string> = {
  unauthorized: "errUnauthorized",
  bad_request: "errBadRequest",
  not_found: "errNotFound",
  too_long: "errTooLong",
  daily_cap: "errDailyCap",
  unknown_service: "errUnknownService",
  rate_limit: "errRateLimit",
  failed: "errFailed",
  timeout: "errTimeout",
  empty: "errEmpty",
  config: "errConfig",
  network: "errNetwork",
  auth_email_taken: "authEmailTaken",
  auth_bad_credentials: "authBadCredentials",
  auth_fields_missing: "authBadCredentials",
  auth_password_short: "authPasswordShort",
  auth_email_invalid: "authEmailInvalid",
  auth_name_short: "authNameShort",
};

export function errorKey(code: string | undefined | null): string {
  if (!code) return "errGeneric";
  return ERROR_KEYS[code] ?? "errGeneric";
}
