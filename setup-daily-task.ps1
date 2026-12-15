# Windows 작업 스케줄러에 매일 오전 7시 30분 자동 뉴스 수집 등록 스크립트
$ErrorActionPreference = "Stop"
$ProjectDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$NodePath = (Get-Command node).Source
$TaskName = "NewsMoa-Daily-Collect"

$Action = New-ScheduledTaskAction -Execute $NodePath -Argument "collect.js" -WorkingDirectory $ProjectDir
$Trigger = New-ScheduledTaskTrigger -Daily -At 07:30AM
$Settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries

Register-ScheduledTask -TaskName $TaskName -Action $Action -Trigger $Trigger -Settings $Settings -Description "충남교육청, 부여교육지원청, 부여고등학교 일일 뉴스 자동 수집" -Force
Write-Host "작업 스케줄러 등록 완료: $TaskName (매일 오전 07:30 실행)"
