' Abre o PowerShell sem janela de console. O argumento é o script .ps1.
If WScript.Arguments.Count < 1 Then WScript.Quit 1
script = WScript.Arguments(0)
CreateObject("Wscript.Shell").Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -File """ & script & """", 0, False
