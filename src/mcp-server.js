import { getConfig } from "./config.js";
import { JiraClient } from "./jira-client.js";

// Build the Jira client once at process startup so each tool call can reuse the
// same validated configuration and auth headers.
const config = getConfig();
const jira = new JiraClient({
  baseUrl: config.jiraBaseUrl,
  email: config.jiraEmail,
  apiToken: config.jiraApiToken,
  defaultProjectKey: config.jiraProjectKey
});

const TOOL_DEFINITIONS = [
  {
    name: "jira_get_my_profile",
    description: "Fetch the Jira profile for the configured service account.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false
    }
  },
  {
    name: "jira_list_projects",
    description: "List Jira projects visible to the configured account.",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false
    }
  },
  {
    name: "jira_search_issues",
    description: "Search Jira issues with JQL.",
    inputSchema: {
      type: "object",
      properties: {
        jql: {
          type: "string",
          description: "Jira Query Language expression. Defaults to the configured project."
        },
        maxResults: {
          type: "number",
          description: "Maximum number of issues to return.",
          default: 10
        }
      },
      additionalProperties: false
    }
  },
  {
    name: "jira_get_issue",
    description: "Fetch a Jira issue by key or ID.",
    inputSchema: {
      type: "object",
      properties: {
        issueKeyOrId: {
          type: "string",
          description: "Issue key like DEMO-123 or a Jira issue ID."
        }
      },
      required: ["issueKeyOrId"],
      additionalProperties: false
    }
  },
  {
    name: "jira_create_issue",
    description: "Create a Jira issue in the configured project or a provided project key.",
    inputSchema: {
      type: "object",
      properties: {
        projectKey: {
          type: "string",
          description: "Optional Jira project key. Defaults to JIRA_PROJECT_KEY."
        },
        summary: {
          type: "string",
          description: "Issue summary."
        },
        description: {
          type: "string",
          description: "Plain text issue description."
        },
        issueType: {
          type: "string",
          description: "Jira issue type name such as Task, Story, or Bug.",
          default: "Task"
        }
      },
      required: ["summary", "description"],
      additionalProperties: false
    }
  },
  {
    name: "jira_add_comment",
    description: "Add a comment to an existing Jira issue.",
    inputSchema: {
      type: "object",
      properties: {
        issueKeyOrId: {
          type: "string",
          description: "Issue key like DEMO-123 or a Jira issue ID."
        },
        comment: {
          type: "string",
          description: "Comment text to add."
        }
      },
      required: ["issueKeyOrId", "comment"],
      additionalProperties: false
    }
  }
];

/**
 * Writes a single MCP/JSON-RPC message to stdout using the standard
 * `Content-Length` framing expected by stdio-based clients.
 *
 * @param {unknown} message
 */
function writeMessage(message) {
  const payload = Buffer.from(JSON.stringify(message), "utf8");
  process.stdout.write(`Content-Length: ${payload.length}\r\n\r\n`);
  process.stdout.write(payload);
}

/**
 * Normalizes tool results into the text content shape most MCP clients expect.
 *
 * @param {unknown} data
 */
function createTextResult(data) {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(data, null, 2)
      }
    ]
  };
}

/**
 * Creates a JSON-RPC error response object.
 *
 * @param {string | number | null} id
 * @param {number} code
 * @param {string} message
 */
function createError(id, code, message) {
  return {
    jsonrpc: "2.0",
    id,
    error: {
      code,
      message
    }
  };
}

/**
 * Dispatches a tool call from the MCP layer into the Jira client.
 *
 * @param {string} name
 * @param {Record<string, any>} [args]
 */
async function handleToolCall(name, args = {}) {
  switch (name) {
    case "jira_get_my_profile":
      return createTextResult(await jira.getMyself());
    case "jira_list_projects":
      return createTextResult(await jira.listProjects());
    case "jira_search_issues":
      return createTextResult(await jira.searchIssues(args));
    case "jira_get_issue":
      return createTextResult(await jira.getIssue(args.issueKeyOrId));
    case "jira_create_issue":
      return createTextResult(await jira.createIssue(args));
    case "jira_add_comment":
      return createTextResult(await jira.addComment(args.issueKeyOrId, args.comment));
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

/**
 * Handles the subset of MCP/JSON-RPC methods this server currently supports.
 *
 * @param {{ id?: string | number | null, method?: string, params?: any }} message
 */
async function handleRequest(message) {
  const { id, method, params } = message;

  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: "2024-11-05",
        serverInfo: {
          name: "jira-mcp-server",
          version: "0.1.0"
        },
        capabilities: {
          tools: {}
        }
      }
    };
  }

  if (method === "notifications/initialized") {
    return null;
  }

  if (method === "tools/list") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        tools: TOOL_DEFINITIONS
      }
    };
  }

  if (method === "tools/call") {
    const result = await handleToolCall(params?.name, params?.arguments || {});
    return {
      jsonrpc: "2.0",
      id,
      result
    };
  }

  if (method === "ping") {
    return {
      jsonrpc: "2.0",
      id,
      result: {}
    };
  }

  return createError(id, -32601, `Method not found: ${method}`);
}

let buffer = Buffer.alloc(0);

/**
 * Parses one or more framed MCP messages from the accumulated stdin buffer.
 *
 * Stdio streams can split headers/body across chunks or combine multiple
 * messages into one chunk, so the parser loops until it no longer has a full
 * message available.
 */
function processBuffer() {
  while (true) {
    const headerEnd = buffer.indexOf("\r\n\r\n");

    if (headerEnd === -1) {
      return;
    }

    const headerText = buffer.slice(0, headerEnd).toString("utf8");
    const headers = headerText.split("\r\n");
    const contentLengthHeader = headers.find((header) => header.toLowerCase().startsWith("content-length:"));

    if (!contentLengthHeader) {
      throw new Error("Missing Content-Length header");
    }

    const contentLength = Number(contentLengthHeader.split(":")[1].trim());
    const messageStart = headerEnd + 4;
    const messageEnd = messageStart + contentLength;

    if (buffer.length < messageEnd) {
      return;
    }

    const payload = buffer.slice(messageStart, messageEnd).toString("utf8");
    buffer = buffer.slice(messageEnd);

    let message;

    try {
      message = JSON.parse(payload);
    } catch (error) {
      writeMessage(createError(null, -32700, `Parse error: ${error.message}`));
      continue;
    }

    Promise.resolve(handleRequest(message))
      .then((response) => {
        if (response) {
          writeMessage(response);
        }
      })
      .catch((error) => {
        writeMessage(createError(message.id ?? null, -32000, error.message));
      });
  }
}

process.stdin.on("data", (chunk) => {
  buffer = Buffer.concat([buffer, chunk]);

  try {
    // Keep the event handler small by delegating framing and dispatch to the
    // parser above.
    processBuffer();
  } catch (error) {
    writeMessage(createError(null, -32000, error.message));
  }
});
