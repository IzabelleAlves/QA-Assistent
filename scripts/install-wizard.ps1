# Janela Next / Avançar / Concluir. Só coleta os campos e chama scripts/install.js.
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -Name ConsoleWindow -Namespace Native -MemberDefinition @"
[DllImport("kernel32.dll")] public static extern IntPtr GetConsoleWindow();
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
"@
$console = [Native.ConsoleWindow]::GetConsoleWindow()
if ($console -ne [IntPtr]::Zero) { [void][Native.ConsoleWindow]::ShowWindow($console, 0) }

$root = Split-Path -Parent $PSScriptRoot
$form = New-Object System.Windows.Forms.Form
$form.Text = "Instalar Assistente de QA"
$form.ClientSize = New-Object System.Drawing.Size(520, 420)
$form.StartPosition = "CenterScreen"
$form.FormBorderStyle = "FixedDialog"
$form.MaximizeBox = $false

$bar = New-Object System.Windows.Forms.Panel
$bar.Dock = "Bottom"
$bar.Height = 52
$form.Controls.Add($bar)
$back = New-Object System.Windows.Forms.Button
$back.Text = "Voltar"
$back.Size = New-Object System.Drawing.Size(90, 28)
$back.Location = New-Object System.Drawing.Point(300, 12)
$next = New-Object System.Windows.Forms.Button
$next.Text = "Avançar"
$next.Size = New-Object System.Drawing.Size(100, 28)
$next.Location = New-Object System.Drawing.Point(400, 12)
$bar.Controls.Add($back)
$bar.Controls.Add($next)
$form.AcceptButton = $next

$pages = @()
function Add-Page([string]$title) {
  $panel = New-Object System.Windows.Forms.Panel
  $panel.Dock = "Fill"
  $panel.Visible = $false
  $heading = New-Object System.Windows.Forms.Label
  $heading.Text = $title
  $heading.Font = New-Object System.Drawing.Font("Segoe UI", 12, [System.Drawing.FontStyle]::Bold)
  $heading.Location = New-Object System.Drawing.Point(16, 12)
  $heading.AutoSize = $true
  $panel.Controls.Add($heading)
  $form.Controls.Add($panel)
  $script:pages += $panel
  return $panel
}

function Add-Field($panel, [string]$label, [int]$top, [bool]$secret = $false) {
  $caption = New-Object System.Windows.Forms.Label
  $caption.Text = $label
  $caption.Location = New-Object System.Drawing.Point(16, $top)
  $caption.Size = New-Object System.Drawing.Size(480, 18)
  $box = New-Object System.Windows.Forms.TextBox
  $box.Location = New-Object System.Drawing.Point(16, ($top + 20))
  $box.Size = New-Object System.Drawing.Size(480, 24)
  if ($secret) { $box.UseSystemPasswordChar = $true }
  $panel.Controls.Add($caption)
  $panel.Controls.Add($box)
  return $box
}

$welcome = Add-Page "Assistente de QA"
$intro = New-Object System.Windows.Forms.Label
$intro.Text = "Este assistente instala o servidor local e conecta o Cursor ou o VS Code.`r`n`r`nVocê informa o site do Jira e as credenciais. A instalação confere o acesso antes de registrar o editor. Na primeira vez no editor, habilite o servidor QA-Assistent."
$intro.Location = New-Object System.Drawing.Point(16, 52)
$intro.Size = New-Object System.Drawing.Size(480, 120)
$welcome.Controls.Add($intro)

$jira = Add-Page "Jira"
$url = Add-Field $jira "Site (https://seu-site.atlassian.net)" 52
$email = Add-Field $jira "E-mail da conta Atlassian" 110
$token = Add-Field $jira "Token de API" 168 $true

$xray = Add-Page "Xray e editor"
$write = New-Object System.Windows.Forms.CheckBox
$write.Text = "Habilitar publicação no Xray"
$write.Checked = $true
$write.Location = New-Object System.Drawing.Point(16, 52)
$write.AutoSize = $true
$xray.Controls.Add($write)
$clientId = Add-Field $xray "Client ID" 84
$clientSecret = Add-Field $xray "Client Secret" 142 $true
$editorLabel = New-Object System.Windows.Forms.Label
$editorLabel.Text = "Editor"
$editorLabel.Location = New-Object System.Drawing.Point(16, 210)
$editorLabel.AutoSize = $true
$editor = New-Object System.Windows.Forms.ComboBox
$editor.Location = New-Object System.Drawing.Point(16, 230)
$editor.Size = New-Object System.Drawing.Size(480, 24)
$editor.DropDownStyle = "DropDownList"
[void]$editor.Items.AddRange(@("Cursor e VS Code", "Somente Cursor", "Somente VS Code"))
$editor.SelectedIndex = 0
$xray.Controls.Add($editorLabel)
$xray.Controls.Add($editor)

$advanced = Add-Page "Avançado"
$linkType = Add-Field $advanced "ID do vínculo de cobertura" 52
$relationLabel = New-Object System.Windows.Forms.Label
$relationLabel.Text = "Direção do vínculo, vista do Test"
$relationLabel.Location = New-Object System.Drawing.Point(16, 110)
$relationLabel.AutoSize = $true
$relation = New-Object System.Windows.Forms.ComboBox
$relation.Location = New-Object System.Drawing.Point(16, 130)
$relation.Size = New-Object System.Drawing.Size(200, 24)
$relation.DropDownStyle = "DropDownList"
[void]$relation.Items.AddRange(@("outward", "inward"))
$relation.SelectedIndex = 0
$linkHint = New-Object System.Windows.Forms.Label
$linkHint.Location = New-Object System.Drawing.Point(16, 170)
$linkHint.Size = New-Object System.Drawing.Size(480, 40)
$advanced.Controls.Add($relationLabel)
$advanced.Controls.Add($relation)
$advanced.Controls.Add($linkHint)

$progress = Add-Page "Instalação"
$log = New-Object System.Windows.Forms.TextBox
$log.Multiline = $true
$log.ReadOnly = $true
$log.ScrollBars = "Vertical"
$log.Location = New-Object System.Drawing.Point(16, 52)
$log.Size = New-Object System.Drawing.Size(480, 250)
$progress.Controls.Add($log)

$script:index = 0
$script:running = $false

function Show-Page {
  for ($i = 0; $i -lt $pages.Count; $i++) { $pages[$i].Visible = ($i -eq $script:index) }
  $back.Enabled = ($script:index -gt 0 -and -not $script:running -and $script:index -lt ($pages.Count - 1))
  if ($script:index -eq ($pages.Count - 1)) {
    $next.Text = "Fechar"
    $next.Enabled = -not $script:running
  } elseif ($script:index -eq ($pages.Count - 2)) {
    $next.Text = "Concluir"
    $next.Enabled = $true
  } else {
    $next.Text = "Avançar"
    $next.Enabled = $true
  }
}

function Set-InstallEnv($process, [string]$name, [string]$value) {
  if ($value) { $process.EnvironmentVariables[$name] = $value }
}

function Get-NodeMajor([string]$exe) {
  try {
    $raw = & $exe -p "process.versions.node"
    if ($raw -match '^(\d+)\.') { return [int]$Matches[1] }
  } catch {}
  return 0
}

function Ensure-Node {
  $cmd = Get-Command node -ErrorAction SilentlyContinue
  if ($cmd -and (Get-NodeMajor $cmd.Source) -ge 22) { return $cmd.Source }
  $arch = if ($env:PROCESSOR_ARCHITECTURE -eq "ARM64") { "win-arm64" } else { "win-x64" }
  $runtime = Join-Path $env:LOCALAPPDATA "AssistenteDeQA\node"
  $nodeExe = Join-Path $runtime "node.exe"
  if ((Test-Path $nodeExe) -and (Get-NodeMajor $nodeExe) -ge 22) { return $nodeExe }
  $log.Text = "Não há Node.js 22 nesta máquina. Baixando o Node.js oficial…"
  [System.Windows.Forms.Application]::DoEvents()
  $sums = (Invoke-WebRequest -Uri "https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt" -UseBasicParsing).Content
  $found = [regex]::Match($sums, "(?m)^([a-f0-9]{64})\s+(node-v\d+\.\d+\.\d+-$arch\.zip)$")
  if (-not $found.Success) { throw "Não foi possível localizar o Node.js 22 para Windows." }
  $zip = Join-Path $env:TEMP $found.Groups[2].Value
  Invoke-WebRequest -Uri "https://nodejs.org/dist/latest-v22.x/$($found.Groups[2].Value)" -OutFile $zip -UseBasicParsing
  $actual = (Get-FileHash -Path $zip -Algorithm SHA256).Hash.ToLower()
  if ($actual -ne $found.Groups[1].Value) { throw "O arquivo do Node.js não confere com o hash oficial." }
  $extract = Join-Path $env:TEMP ("node-extract-" + [guid]::NewGuid().ToString("N"))
  Expand-Archive -Path $zip -DestinationPath $extract
  $inner = Get-ChildItem -Path $extract -Directory | Select-Object -First 1
  New-Item -ItemType Directory -Force -Path $runtime | Out-Null
  Copy-Item -Path (Join-Path $inner.FullName "*") -Destination $runtime -Recurse -Force
  Remove-Item -Path $extract -Recurse -Force
  Remove-Item -Path $zip -Force
  return $nodeExe
}

function Start-Install {
  $script:running = $true
  $script:index = $pages.Count - 1
  $log.Text = "Conferindo acesso e instalando…"
  Show-Page
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  try {
    $psi.FileName = Ensure-Node
  } catch {
    $log.Text = $_.Exception.Message
    $script:running = $false
    Show-Page
    return
  }
  $psi.Arguments = "scripts/install.js --from-env"
  $psi.WorkingDirectory = $root
  $psi.UseShellExecute = $false
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.CreateNoWindow = $true
  Set-InstallEnv $psi "QA_INSTALL_JIRA_URL" $url.Text.Trim()
  Set-InstallEnv $psi "QA_INSTALL_JIRA_EMAIL" $email.Text.Trim()
  Set-InstallEnv $psi "QA_INSTALL_JIRA_TOKEN" $token.Text
  Set-InstallEnv $psi "QA_INSTALL_XRAY_WRITE" $(if ($write.Checked) { "true" } else { "false" })
  Set-InstallEnv $psi "QA_INSTALL_XRAY_CLIENT_ID" $clientId.Text.Trim()
  Set-InstallEnv $psi "QA_INSTALL_XRAY_CLIENT_SECRET" $clientSecret.Text
  $editorValue = @("both", "cursor", "vscode")[$editor.SelectedIndex]
  Set-InstallEnv $psi "QA_INSTALL_EDITOR" $editorValue
  Set-InstallEnv $psi "QA_INSTALL_LINK_TYPE_ID" $linkType.Text.Trim()
  Set-InstallEnv $psi "QA_INSTALL_RELATION" $relation.SelectedItem
  try {
    $process = New-Object System.Diagnostics.Process
    $process.StartInfo = $psi
    $stdout = New-Object System.Text.StringBuilder
    $stderr = New-Object System.Text.StringBuilder
    $process.add_OutputDataReceived({ if ($EventArgs.Data) { [void]$stdout.AppendLine($EventArgs.Data) } })
    $process.add_ErrorDataReceived({ if ($EventArgs.Data) { [void]$stderr.AppendLine($EventArgs.Data) } })
    [void]$process.Start()
    $process.BeginOutputReadLine()
    $process.BeginErrorReadLine()
    $process.WaitForExit()
    if ($process.ExitCode -eq 0) {
      $log.Text = $stdout.ToString().Trim()
    } else {
      $log.Text = "A instalação parou.`r`n`r`n$($stderr.ToString().Trim())"
    }
  } catch {
    $log.Text = $_.Exception.Message
  }
  $script:running = $false
  Show-Page
}

function Find-CoverageLink([string]$node) {
  $psi = New-Object System.Diagnostics.ProcessStartInfo
  $psi.FileName = $node
  $psi.Arguments = "scripts/install-discover.js"
  $psi.WorkingDirectory = $root
  $psi.UseShellExecute = $false
  $psi.RedirectStandardOutput = $true
  $psi.RedirectStandardError = $true
  $psi.CreateNoWindow = $true
  $psi.EnvironmentVariables["JIRA_BASE_URL"] = $url.Text.Trim()
  $psi.EnvironmentVariables["JIRA_EMAIL"] = $email.Text.Trim()
  $psi.EnvironmentVariables["JIRA_API_TOKEN"] = $token.Text
  $psi.EnvironmentVariables["XRAY_WRITE_ENABLED"] = $(if ($write.Checked) { "true" } else { "false" })
  $psi.EnvironmentVariables["XRAY_CLIENT_ID"] = $clientId.Text.Trim()
  $psi.EnvironmentVariables["XRAY_CLIENT_SECRET"] = $clientSecret.Text
  $process = New-Object System.Diagnostics.Process
  $process.StartInfo = $psi
  [void]$process.Start()
  $stdout = $process.StandardOutput.ReadToEnd()
  $stderr = $process.StandardError.ReadToEnd()
  $process.WaitForExit()
  if ($process.ExitCode -ne 0) { throw $stderr.Trim() }
  return $stdout.Trim() | ConvertFrom-Json
}

$back.Add_Click({
  if ($script:index -gt 0) { $script:index -= 1; Show-Page }
})
$next.Add_Click({
  if ($script:index -eq ($pages.Count - 1)) { $form.Close(); return }
  if ($script:index -eq 1) {
    if (-not $url.Text.Trim() -or -not $email.Text.Trim() -or -not $token.Text) {
      [void][System.Windows.Forms.MessageBox]::Show("Informe o site, o e-mail e o token.")
      return
    }
  }
  if ($script:index -eq 2 -and $write.Checked -and (-not $clientId.Text.Trim() -or -not $clientSecret.Text)) {
    [void][System.Windows.Forms.MessageBox]::Show("Informe o Client ID e o Client Secret, ou desmarque a publicacao.")
    return
  }
  if ($script:index -eq 2) {
    $next.Enabled = $false
    $next.Text = "Consultando..."
    try {
      $node = Ensure-Node
      $found = Find-CoverageLink $node
      if ($found -and $found.id) {
        $linkType.Text = [string]$found.id
        $relation.SelectedItem = [string]$found.direction
        $linkHint.Text = "Encontrado no Jira: $($found.name), lado $($found.label)."
      } else {
        $linkHint.Text = "Nenhum vínculo com o texto tests foi encontrado. Informe o ID."
      }
    } catch {
      [void][System.Windows.Forms.MessageBox]::Show($_.Exception.Message)
      Show-Page
      return
    }
  }
  if ($script:index -eq ($pages.Count - 2)) { Start-Install; return }
  $script:index += 1
  Show-Page
})

Show-Page
[void]$form.ShowDialog()
