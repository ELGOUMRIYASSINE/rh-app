$ErrorActionPreference = 'Stop'
$dir = $PSScriptRoot

# Le nom de la tâche contient le numéro de série : plusieurs ponts (un par pointeuse)
# peuvent ainsi tourner sur le même PC sans se remplacer.
$cfg  = Get-Content -Raw -Path "$dir\config.json" | ConvertFrom-Json
$name = "YGHR-Pointeuse-$($cfg.serialNumber)"

$node = (Get-Command node -ErrorAction SilentlyContinue).Source
if (-not $node) {
  Write-Host 'Node.js introuvable. Installez la version LTS depuis https://nodejs.org puis relancez installer.bat.'
  exit 1
}
$major = [int]((& $node -v).TrimStart('v').Split('.')[0])
if ($major -lt 18) {
  Write-Host "Node.js $major est trop ancien : installez la version LTS depuis https://nodejs.org."
  exit 1
}

if (-not (Test-Path "$dir\node_modules")) {
  Write-Host 'Installation des dependances...'
  Push-Location $dir
  cmd /c npm install --omit=dev
  Pop-Location
}

Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue

$action    = New-ScheduledTaskAction -Execute $node -Argument 'bridge.js' -WorkingDirectory $dir
$trigger   = New-ScheduledTaskTrigger -AtStartup
$principal = New-ScheduledTaskPrincipal -UserId 'SYSTEM' -LogonType ServiceAccount -RunLevel Highest
$settings  = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
              -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) `
              -ExecutionTimeLimit (New-TimeSpan -Seconds 0) -MultipleInstances IgnoreNew

Register-ScheduledTask -TaskName $name -Action $action -Trigger $trigger -Principal $principal -Settings $settings | Out-Null
Start-ScheduledTask -TaskName $name

Write-Host ''
Write-Host "Installation terminee pour la pointeuse $($cfg.deviceName) (SN $($cfg.serialNumber))."
Write-Host 'Le pont tourne en arriere-plan et demarre avec Windows.'
Write-Host "Journal : $dir\bridge.log"
