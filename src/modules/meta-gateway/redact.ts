/** Removes secrets from text before it can reach an error message or a log. */
export function makeRedactor(secrets: string[]): (text: string) => string {
  const known = secrets.filter((s) => s.length >= 8);
  return (text: string) => {
    let out = text;
    for (const s of known) out = out.split(s).join("[REDACTED]");
    return out
      .replace(/(access_token|appsecret_proof|client_secret)=[^&\s"']+/gi, "$1=[REDACTED]")
      .replace(/\bEAA[A-Za-z0-9]{20,}\b/g, "[REDACTED]");
  };
}
