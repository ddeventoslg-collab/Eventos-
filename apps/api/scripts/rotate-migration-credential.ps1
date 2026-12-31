$ErrorActionPreference = "Stop"
$securePassword = Read-Host "Contraseña actual de root de MariaDB 11.4 (no se mostrará)" -AsSecureString
$pointer = [IntPtr]::Zero

try {
  $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
  $env:EVENTFLOW_ROOT_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
  Push-Location (Join-Path $PSScriptRoot "..")
  try {
    node scripts/rotate-migration-credential.cjs
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  } finally {
    Pop-Location
  }
} finally {
  Remove-Item Env:EVENTFLOW_ROOT_PASSWORD -ErrorAction SilentlyContinue
  if ($pointer -ne [IntPtr]::Zero) {
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
  }
  $securePassword.Dispose()
}
