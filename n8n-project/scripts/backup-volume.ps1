$ErrorActionPreference = "Stop"
$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$backupDir = Join-Path $PSScriptRoot "..\backups\volume"
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
$resolvedBackupDir = (Resolve-Path $backupDir).Path
$archiveName = "n8n_data_$timestamp.tar.gz"

docker run --rm `
  -v n8n_jira_local_data:/data:ro `
  -v "${resolvedBackupDir}:/backup" `
  alpine tar czf "/backup/$archiveName" -C /data .

if ($LASTEXITCODE -ne 0) { throw "Backup failed with exit code $LASTEXITCODE" }
Write-Host "Backup created: $resolvedBackupDir\$archiveName"

