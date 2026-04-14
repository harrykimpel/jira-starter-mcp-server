/**
 * Creates the HTTP Basic auth header Jira Cloud expects for email/token auth.
 *
 * @param {string} email
 * @param {string} apiToken
 * @returns {string}
 */
function buildAuthHeader(email, apiToken) {
  const raw = `${email}:${apiToken}`;
  return `Basic ${Buffer.from(raw).toString("base64")}`;
}

/**
 * Thin wrapper around the Jira Cloud REST API used by the MCP server.
 */
export class JiraClient {
  /**
   * @param {{
   *   baseUrl: string,
   *   email: string,
   *   apiToken: string,
   *   defaultProjectKey: string
   * }} options
   */
  constructor({ baseUrl, email, apiToken, defaultProjectKey }) {
    this.baseUrl = baseUrl;
    this.defaultProjectKey = defaultProjectKey;
    this.headers = {
      Authorization: buildAuthHeader(email, apiToken),
      Accept: "application/json",
      "Content-Type": "application/json"
    };
  }

  /**
   * Sends a Jira API request with shared auth headers and basic error handling.
   *
   * Non-204 responses are assumed to be JSON because that is what the Jira
   * endpoints used by this server return.
   *
   * @param {string} path
   * @param {RequestInit} [options]
   * @returns {Promise<any>}
   */
  async request(path, options = {}) {
    const response = await fetch(`${this.baseUrl}${path}`, {
      ...options,
      headers: {
        ...this.headers,
        ...(options.headers || {})
      }
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(`Jira request failed (${response.status}): ${body}`);
    }

    if (response.status === 204) {
      return null;
    }

    return response.json();
  }

  /**
   * Returns the Jira profile for the authenticated account.
   */
  async getMyself() {
    return this.request("/rest/api/3/myself");
  }

  /**
   * Lists Jira projects visible to the configured account.
   */
  async listProjects() {
    return this.request("/rest/api/3/project/search");
  }

  /**
   * Fetches a single Jira issue by key or numeric ID.
   *
   * @param {string} issueKeyOrId
   */
  async getIssue(issueKeyOrId) {
    return this.request(`/rest/api/3/issue/${encodeURIComponent(issueKeyOrId)}`, {
      method: "GET"
    });
  }

  /**
   * Runs a JQL search.
   *
   * The default query scopes results to the configured project and returns
   * newest issues first so MCP clients get a sensible out-of-the-box result.
   *
   * @param {{ jql?: string, maxResults?: number }} [options]
   */
  async searchIssues({ jql = `project = ${this.defaultProjectKey} ORDER BY created DESC`, maxResults = 10 } = {}) {
    return this.request("/rest/api/3/search/jql", {
      method: "POST",
      body: JSON.stringify({
        jql,
        maxResults,
        fields: ["summary", "status", "assignee", "issuetype", "priority", "created"]
      })
    });
  }

  /**
   * Adds a plain-text comment by wrapping it in Atlassian Document Format.
   *
   * @param {string} issueKeyOrId
   * @param {string} comment
   */
  async addComment(issueKeyOrId, comment) {
    return this.request(`/rest/api/3/issue/${encodeURIComponent(issueKeyOrId)}/comment`, {
      method: "POST",
      body: JSON.stringify({
        body: {
          type: "doc",
          version: 1,
          content: [
            {
              type: "paragraph",
              content: [
                {
                  type: "text",
                  text: comment
                }
              ]
            }
          ]
        }
      })
    });
  }

  /**
   * Creates an issue using the default project unless a project key is supplied.
   * Plain-text descriptions are converted into Atlassian Document Format.
   *
   * @param {{
   *   projectKey?: string,
   *   summary: string,
   *   description: string,
   *   issueType?: string
   * }} options
   */
  async createIssue({
    projectKey = this.defaultProjectKey,
    summary,
    description,
    issueType = "Task"
  }) {
    return this.request("/rest/api/3/issue", {
      method: "POST",
      body: JSON.stringify({
        fields: {
          project: { key: projectKey },
          summary,
          issuetype: { name: issueType },
          description: {
            type: "doc",
            version: 1,
            content: [
              {
                type: "paragraph",
                content: [
                  {
                    type: "text",
                    text: description
                  }
                ]
              }
            ]
          }
        }
      })
    });
  }
}
