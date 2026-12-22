# Atualiza ou remove a instalação. A confirmação da remoção acontece aqui.
param(
  [Parameter(Mandatory = $true)]
  [ValidateSet("update", "uninstall")]
  [string]$Action
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Windows.Forms

function Find-InstalledNode {
  $cmd = Get-Command node -ErrorAction SilentlyContinue
  if ($cmd) {
    try {
      $raw = & $cmd.Source -p "process.versions.node"
      if ($raw -match '^(\d+)\.' -and [int]$Matches[1] -ge 22) { return $cmd.Source }
    } catch {}
  }
  $bundled = Join-Path $env:LOCALAPPDATA "AssistenteDeQA\node\node.exe"
  if (Test-Path $bundled) { return $bundled }
  throw "Não há Node.js 22 nesta máquina."
}

if ($Action -eq "uninstall") {
  $answer = [System.Windows.Forms.MessageBox]::Show(
    "Remover o Assistente de QA desta máquina? A pasta instalada e o .env serão apagados. Os outros servidores do editor permanecem.",
    "Desinstalar Assistente de QA",
    "YesNo",
    "Warning"
  )
  if ($answer -ne "Yes") { exit 0 }
}

$root = Split-Path -Parent $PSScriptRoot
$node = Find-InstalledNode
$script = if ($Action -eq "update") { "scripts/install.js" } else { "scripts/uninstall.js" }
$arguments = if ($Action -eq "update") { "--update" } else { "" }
$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.FileName = $node
$psi.Arguments = "$script $arguments".Trim()
$psi.WorkingDirectory = $root
$psi.UseShellExecute = $false
$psi.RedirectStandardOutput = $true
$psi.RedirectStandardError = $true
$psi.CreateNoWindow = $true
$process = New-Object System.Diagnostics.Process
$process.StartInfo = $psi
[void]$process.Start()
$stdout = $process.StandardOutput.ReadToEnd()
$stderr = $process.StandardError.ReadToEnd()
$process.WaitForExit()
$message = if ($process.ExitCode -eq 0) { $stdout.Trim() } else { $stderr.Trim() }
$icon = if ($process.ExitCode -eq 0) { "Information" } else { "Error" }
[void][System.Windows.Forms.MessageBox]::Show($message, "Assistente de QA", "OK", $icon)
exit $process.ExitCode
