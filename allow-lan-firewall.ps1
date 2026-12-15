# 관리자 권한 PowerShell에서 실행하면 내부망(같은 학교/사무실 네트워크)에서
# http://<내PC_IP>:3456 으로 접속할 수 있도록 Windows 방화벽 인바운드 포트 3456을 허용합니다.
$ErrorActionPreference = "Stop"

$ruleName = "NewsMoa-3456"
$existing = Get-NetFirewallRule -DisplayName $ruleName -ErrorAction SilentlyContinue

if ($existing) {
  Write-Host "이미 방화벽 규칙($ruleName)이 등록되어 있습니다."
} else {
  New-NetFirewallRule -DisplayName $ruleName `
    -Direction Inbound `
    -Protocol TCP `
    -LocalPort 3456 `
    -Action Allow `
    -Profile Any `
    -Description "충남·부여 교육 뉴스 브리핑 웹 대시보드 내부망 접속 허용"
  Write-Host "방화벽 인바운드 포트 3456 허용 완료!"
}
