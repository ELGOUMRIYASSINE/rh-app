$dir  = $PSScriptRoot
$cfg  = Get-Content -Raw -Path "$dir\config.json" | ConvertFrom-Json
$name = "YGHR-Pointeuse-$($cfg.serialNumber)"

Stop-ScheduledTask -TaskName $name -ErrorAction SilentlyContinue
Unregister-ScheduledTask -TaskName $name -Confirm:$false -ErrorAction SilentlyContinue

# Ancien nom de tâche (pont installé avant la génération par YGHR).
Unregister-ScheduledTask -TaskName 'PointeuseBridge' -Confirm:$false -ErrorAction SilentlyContinue

Write-Host "Pont desinstalle pour la pointeuse SN $($cfg.serialNumber)."
