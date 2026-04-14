import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

/**
 * Loads environment variables from a local `.env` file if one exists.
 *
 * The loader is intentionally tiny and conservative:
 * - blank lines and comments are ignored
 * - only the first `=` splits key from value
 * - existing process-level environment variables win
 */
function loadDotEnv() {
  const envPath = resolve(process.cwd(), ".env");

  if (!existsSync(envPath)) {
    return;
  }

  const contents = readFileSync(envPath, "utf8");
  const lines = contents.split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    const separatorIndex = trimmed.indexOf("=");

    if (separatorIndex === -1) {
      continue;
    }

    const key = trimmed.slice(0, separatorIndex).trim();
    const value = trimmed.slice(separatorIndex + 1).trim();

    if (!(key in process.env)) {
      process.env[key] = value;
    }
  }
}

/**
 * Returns a required environment variable or throws a startup error that
 * clearly identifies the missing setting.
 *
 * @param {string} name
 * @returns {string}
 */
function requireEnv(name) {
  const value = process.env[name];

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

/**
 * Reads and validates runtime configuration for the Jira integration.
 *
 * `jiraBaseUrl` is normalized to avoid double slashes when request paths are
 * appended later.
 *
 * @returns {{
 *   jiraBaseUrl: string,
 *   jiraEmail: string,
 *   jiraApiToken: string,
 *   jiraProjectKey: string
 * }}
 */
export function getConfig() {
  loadDotEnv();

  return {
    jiraBaseUrl: requireEnv("JIRA_BASE_URL").replace(/\/$/, ""),
    jiraEmail: requireEnv("JIRA_EMAIL"),
    jiraApiToken: requireEnv("JIRA_API_TOKEN"),
    jiraProjectKey: requireEnv("JIRA_PROJECT_KEY")
  };
}
