' Life OS portable launcher (runs hidden). Shows a dialog when startup fails.
' Keep this file pure ASCII: wscript/cscript parse .vbs with the system ANSI
' code page, so non-ASCII text here breaks the script itself.
Option Explicit
Dim fso, sh, root, nodeExe, scriptPath, rc, message, detail, args, i

Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")

root = fso.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = root
sh.Environment("Process")("LIFE_OS_DATA_DIR") = root & "\data"

If fso.FileExists(root & "\runtime\node.exe") Then
  nodeExe = root & "\runtime\node.exe"
Else
  nodeExe = "node"
End If

scriptPath = root & "\tools\portable\launcher.mjs"

detail = ""
rc = 1
On Error Resume Next
args = ""
For i = 0 To WScript.Arguments.Count - 1
  args = args & " " & """" & WScript.Arguments(i) & """"
Next
rc = sh.Run("""" & nodeExe & """ """ & scriptPath & """ start" & args, 0, True)
If Err.Number <> 0 Then
  detail = "Could not run Node.js: " & nodeExe & vbCrLf & Err.Description
  Err.Clear
  rc = 1
End If
On Error GoTo 0

If rc <> 0 Then
  message = "Life OS failed to start (exit code " & rc & ")." & vbCrLf & vbCrLf
  If detail <> "" Then message = message & detail & vbCrLf & vbCrLf
  message = message & "Run Start-LifeOS.cmd to see the startup error."
  MsgBox message, 16, "Life OS"
End If

