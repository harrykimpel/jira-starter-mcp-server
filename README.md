# Jira MCP Server

This project is a small Node.js MCP server that exposes Jira Cloud operations as tools over stdio.

## Why this shape

This starter is a good base when you want to:

- let an MCP-compatible client call Jira directly
- give an LLM structured tools for searching and creating Jira issues
- keep Jira access in one small server process instead of wiring HTTP routes first

It uses only built-in Node.js features, including a tiny `.env` loader, so the core integration stays easy to understand and easy to adapt.

## Source overview

The `src` directory is split into three small modules with clear responsibilities:

- `src/config.js`: loads `.env`, validates required settings, and returns normalized runtime configuration
- `src/jira-client.js`: wraps the Jira Cloud REST API and handles authentication, requests, and the Jira operations exposed by the server
- `src/mcp-server.js`: defines MCP tools, translates tool calls into Jira client calls, and handles stdio JSON-RPC framing

At startup, `mcp-server.js` loads configuration, constructs a single `JiraClient`, and then waits for MCP messages on stdin. When a client calls a tool, the server dispatches to the matching Jira client method and returns the JSON result as MCP text content.

## Requirements

- Node.js 18 or newer
- A Jira Cloud site
- A Jira API token for the account that will make API calls

## Setup

1. Copy `.env.example` to `.env`.
2. Fill in these values:

- `JIRA_BASE_URL`: your Jira Cloud URL, for example `https://acme.atlassian.net`
- `JIRA_EMAIL`: the Atlassian account email used for API calls
- `JIRA_API_TOKEN`: your Atlassian API token
- `JIRA_PROJECT_KEY`: default Jira project key for issue operations

3. Start the MCP server:

```bash
npm start
```

Or during development:

```bash
npm run dev
```

The server communicates over stdio using MCP JSON-RPC framing, so it is meant to be launched by an MCP client rather than called with `curl`.

## Exposed tools

- `jira_get_my_profile`
- `jira_list_projects`
- `jira_search_issues`
- `jira_get_issue`
- `jira_create_issue`
- `jira_add_comment`

## Example MCP client config

Example `mcpServers` entry:

```json
{
  "mcpServers": {
    "jira": {
      "command": "C:/Program Files/nodejs/node.exe",
      "args": ["C:/Users/Administrator/Desktop/Codex/src/mcp-server.js"],
      "cwd": "C:/Users/Administrator/Desktop/Codex"
    }
  }
}
```

If `node` is already on your `PATH`, you can use `"command": "node"` instead. If your client supports environment variables directly, you can also provide the Jira settings there instead of relying on `.env`.

## Example tool calls

Search recent issues in the default project:

```json
{
  "name": "jira_search_issues",
  "arguments": {
    "maxResults": 5
  }
}
```

Create an issue:

```json
{
  "name": "jira_create_issue",
  "arguments": {
    "summary": "Integration test issue",
    "description": "Created from the Jira MCP server",
    "issueType": "Task"
  }
}
```

Add a comment:

```json
{
  "name": "jira_add_comment",
  "arguments": {
    "issueKeyOrId": "DEMO-123",
    "comment": "Adding a note from the MCP server."
  }
}
```

## Next steps

Common extensions from here:

- add more Jira tools like transitions, attachments, and sprint operations
- return slimmer tool payloads if your client prefers concise results
- add OAuth 2.0 if you need user-installed multi-tenant behavior
- add request logging and stronger input validation

## Jira auth note

This server uses basic auth with email plus API token, which is the fastest way to build a server-to-server Jira Cloud integration. If you want a distributable app installed across multiple Jira tenants, the next step is usually Atlassian OAuth 2.0 or Atlassian Connect/Forge, depending on your product goals.
