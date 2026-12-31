$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
[System.Windows.Forms.Application]::EnableVisualStyles()

$apiRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$envPath = Join-Path $apiRoot ".env.demo"

$form = New-Object System.Windows.Forms.Form
$form.Text = "EventFlow QR — configuración local de demostración"
$form.Size = New-Object System.Drawing.Size(610, 360)
$form.StartPosition = "CenterScreen"
$form.FormBorderStyle = "FixedDialog"
$form.MaximizeBox = $false
$form.MinimizeBox = $false

$intro = New-Object System.Windows.Forms.Label
$intro.Text = "Ingresa las claves existentes. No se cambian las cuentas de MariaDB."
$intro.Location = New-Object System.Drawing.Point(18, 16)
$intro.Size = New-Object System.Drawing.Size(560, 28)
$form.Controls.Add($intro)

function Add-PasswordField($labelText, $top) {
  $label = New-Object System.Windows.Forms.Label
  $label.Text = $labelText
  $label.Location = New-Object System.Drawing.Point(18, $top)
  $label.Size = New-Object System.Drawing.Size(560, 22)
  $form.Controls.Add($label)

  $box = New-Object System.Windows.Forms.TextBox
  $box.Location = New-Object System.Drawing.Point(18, ($top + 24))
  $box.Size = New-Object System.Drawing.Size(560, 25)
  $box.UseSystemPasswordChar = $true
  $form.Controls.Add($box)
  return $box
}

$appPassword = Add-PasswordField "Clave de eventflow_demo_app" 52
$migratePassword = Add-PasswordField "Clave de eventflow_demo_migrate (distinta de la anterior)" 112
$adminPassword = Add-PasswordField "Clave de acceso de la cuenta ficticia organizador@eventflow.test" 172

$status = New-Object System.Windows.Forms.Label
$status.Location = New-Object System.Drawing.Point(18, 234)
$status.Size = New-Object System.Drawing.Size(560, 34)
$form.Controls.Add($status)

$save = New-Object System.Windows.Forms.Button
$save.Text = "Guardar configuración local"
$save.Location = New-Object System.Drawing.Point(378, 276)
$save.Size = New-Object System.Drawing.Size(200, 30)
$form.Controls.Add($save)

$save.Add_Click({
  $app = $appPassword.Text
  $migrate = $migratePassword.Text
  $login = $adminPassword.Text

  if (Test-Path $envPath) {
    $status.ForeColor = [System.Drawing.Color]::Firebrick
    $status.Text = "Ya existe .env.demo. Se conservó sin cambios."
    return
  }
  if ($app.Length -lt 20 -or $migrate.Length -lt 20 -or $login.Length -lt 20) {
    $status.ForeColor = [System.Drawing.Color]::Firebrick
    $status.Text = "Cada clave debe tener al menos 20 caracteres."
    return
  }
  if ($app -eq $migrate) {
    $status.ForeColor = [System.Drawing.Color]::Firebrick
    $status.Text = "Las dos cuentas de MariaDB deben usar claves distintas."
    return
  }

  try {
    $appEncoded = [Uri]::EscapeDataString($app)
    $migrateEncoded = [Uri]::EscapeDataString($migrate)
    $content = @(
      "DEMO_DATABASE_URL=mysql://eventflow_demo_app:$appEncoded@127.0.0.1:3307/eventflow_qr_demo"
      "DEMO_MIGRATE_DATABASE_URL=mysql://eventflow_demo_migrate:$migrateEncoded@127.0.0.1:3307/eventflow_qr_demo"
      "DEMO_ADMIN_EMAIL=organizador@eventflow.test"
      "DEMO_ADMIN_PASSWORD=$login"
      ""
    ) -join [Environment]::NewLine
    $utf8 = [System.Text.UTF8Encoding]::new($false)
    [System.IO.File]::WriteAllText($envPath, $content, $utf8)

    $appPassword.Clear()
    $migratePassword.Clear()
    $adminPassword.Clear()
    $app = $null
    $migrate = $null
    $login = $null
    $appEncoded = $null
    $migrateEncoded = $null
    $content = $null
    $status.ForeColor = [System.Drawing.Color]::DarkGreen
    $status.Text = "Configuración guardada localmente; las claves no se mostraron."
    $save.Enabled = $false
  } catch {
    $status.ForeColor = [System.Drawing.Color]::Firebrick
    $status.Text = "No se pudo guardar la configuración local."
  }
})

[void]$form.ShowDialog()
