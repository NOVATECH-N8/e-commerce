param(
  [Parameter(Mandatory=$true)]
  [string]$ArchivePath
)
$ErrorActionPreference = "Stop"
$resolvedArchive = (Resolve-Path $ArchivePath).Path
$archiveDir = Split-Path $resolvedArchive -Parent
$archiveFile = Split-Path $resolvedArchive -Leaf

docker compose -f (Join-Path $PSScriptRoot "..\compose.yaml") down
docker run --rm `
  -v n8n_jira_local_data:/data `
  -v "${archiveDir}:/backup:ro" `
  alpine sh -c "rm -rf /data/* && tar xzf /backup/$archiveFile -C /data"

if ($LASTEXITCODE -ne 0) { throw "Restore failed with exit code $LASTEXITCODE" }
Write-Host "Restored volume from $resolvedArchive. Run 'docker compose up -d' to start n8n."

