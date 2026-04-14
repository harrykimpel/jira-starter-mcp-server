# start-jira-mcp.ps1
$ErrorActionPreference = "Stop"

$env:JIRA_BASE_URL = "https://your-company.atlassian.net"
$env:JIRA_EMAIL = "user@company.com"
$env:JIRA_API_TOKEN = "paste_token_here"
$env:PORT = "3000"

$projectPath = "C:\Users\Administrator\Desktop\Codex"

Write-Host "Starting Jira MCP server from $projectPath"
Write-Host "Expected endpoint: http://127.0.0.1:3000"

Set-Location $projectPath
npm start
