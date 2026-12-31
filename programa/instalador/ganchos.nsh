; Where these files are, for the pages (paginas.nsh) and their pictures.
!define AQUI "${__FILEDIR__}"
; Which build this is, made by scripts/montar-programa.mjs. TESTE exists only in the ones that are not published.
!include /NONFATAL "${AQUI}/montagem.nsh"
!ifndef MONTAGEM
  !define MONTAGEM ""
!endif
!ifdef TESTE
  !define VERSAO_DITA "${VERSION}, em teste ${TESTE}"
!else
  !define VERSAO_DITA "${VERSION}"
!endif
; The hooks run before the installer closes an open Primorion, so they close it first. The server then ends by itself,
; undoing the step in progress, and only after that its files are free. Without this wait, an update over an open
; Primorion would stop in the middle.
; What the person reads in the page of the progress. One phrase. The files are in the list, for who opens the details.
Var Andamento
!macro DIZER FRASE
  ; The same phrase goes to the list of who opened the details.
  DetailPrint "${FRASE}"
  ${If} $Andamento P<> 0
    SendMessage $Andamento ${WM_SETTEXT} 0 "STR:${FRASE}"
  ${EndIf}
!macroend
; The first page of the installer already said that the Primorion is open and that it will be closed: no other box asks.
!macro FECHAR_ABERTO
  nsis_tauri_utils::FindProcessCurrentUser "${MAINBINARYNAME}.exe"
  Pop $R0
  ${If} $R0 = 0
    !insertmacro DIZER "Fechando o Primorion que está aberto..."
    nsis_tauri_utils::KillProcessCurrentUser "${MAINBINARYNAME}.exe"
    Pop $R0
    Sleep 500
  ${EndIf}
!macroend
; The Claude, the Codex and the VS Code keep open the connection that talks to the Primorion. It runs in the same node.exe, and
; never ends by itself while they are open. It holds nothing of the person, so it is ended here: only the ones of this folder,
; and only the ones of the connection. The server is not touched: it ends by itself, saving the work.
!macro FECHAR_CONEXOES
  System::Call 'kernel32::SetEnvironmentVariable(t "PRIMORION_NODE", t "$INSTDIR\recursos\node.exe")'
  nsExec::Exec `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -Command "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $$_.ExecutablePath -eq $$env:PRIMORION_NODE -and $$_.CommandLine -like '*mcp-proprio*' } | ForEach-Object { Stop-Process -Id $$_.ProcessId -Force }"`
  Pop $R4
!macroend
!macro ESPERAR_SERVIDOR
  StrCpy $R9 0
  ${Do}
    ClearErrors
    Delete "$INSTDIR\recursos\node.exe"
    ${IfNot} ${Errors}
      ${ExitDo}
    ${EndIf}
    ; Again from time to time: the program of the AI may open the connection once more.
    IntOp $R4 $R9 % 20
    ${If} $R4 = 0
      !insertmacro DIZER "Encerrando a conexão do Primorion com as suas IAs..."
      !insertmacro FECHAR_CONEXOES
    ${EndIf}
    IntOp $R9 $R9 + 1
    Sleep 500
  ${LoopUntil} $R9 > 120
  ${If} $R9 > 120
    Abort "Um programa ainda usa o Primorion. Feche o Claude, o Codex e o VS Code e tente de novo. Nada foi alterado."
  ${EndIf}
!macroend
; Up to 0.29 the program was called AGENT-HARNESS. The new name goes in the same folder, over it, so that the
; computer keeps one program and the update that opened this installer finds the program where it was.
!define ANTIGO "AGENT-HARNESS"
!macro NSIS_HOOK_PREINSTALL
  ReadRegStr $R8 HKCU "${MANUKEY}\${ANTIGO}" ""
  ${If} $R8 != ""
  ${AndIf} ${FileExists} "$R8\${MAINBINARYNAME}.exe"
    StrCpy $R7 $INSTDIR
    StrCpy $INSTDIR $R8
    SetOutPath $INSTDIR
    ${If} $R7 != $INSTDIR
      RMDir "$R7"
    ${EndIf}
  ${EndIf}
  !insertmacro FECHAR_ABERTO
  !insertmacro ESPERAR_SERVIDOR
  !insertmacro DIZER "Copiando os arquivos. Leva menos de um minuto."
  ; Files that the new version no longer has must not stay from the old one.
  ; In the list, one phrase and not a line for each old file.
  DetailPrint "Tirando os arquivos da versão anterior."
  SetDetailsPrint none
  RMDir /r "$INSTDIR\recursos\harness"
  SetDetailsPrint both
!macroend
; The window needs WebView2. The installer of Tauri skips it in an update, takes the empty version 0.0.0.0 as installed and
; does not look at the result, so on a clean Windows the program could open with nothing to draw with.
!define WEBVIEW2_CHAVE "Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}"
!macro LER_WEBVIEW2
  StrCpy $R5 ""
  ReadRegStr $R5 HKLM "SOFTWARE\WOW6432Node\${WEBVIEW2_CHAVE}" "pv"
  ${If} $R5 == ""
  ${OrIf} $R5 == "0.0.0.0"
    ReadRegStr $R5 HKLM "SOFTWARE\${WEBVIEW2_CHAVE}" "pv"
  ${EndIf}
  ${If} $R5 == ""
  ${OrIf} $R5 == "0.0.0.0"
    ReadRegStr $R5 HKCU "SOFTWARE\${WEBVIEW2_CHAVE}" "pv"
  ${EndIf}
  ${If} $R5 == "0.0.0.0"
    StrCpy $R5 ""
  ${EndIf}
  ; Windows Sandbox has the note in the registry and not the program.
  ${If} $R5 != ""
  ${AndIfNot} ${FileExists} "$PROGRAMFILES32\Microsoft\EdgeWebView\Application\$R5\msedgewebview2.exe"
  ${AndIfNot} ${FileExists} "$LOCALAPPDATA\Microsoft\EdgeWebView\Application\$R5\msedgewebview2.exe"
    StrCpy $R5 ""
  ${EndIf}
!macroend
!macro GARANTIR_WEBVIEW2
  !insertmacro LER_WEBVIEW2
  ${If} $R5 == ""
    !insertmacro DIZER "Instalando o WebView2, da Microsoft. Pode levar uns dois minutos."
    Delete "$TEMP\PrimorionWebView2.exe"
    nsExec::Exec '"$SYSDIR\curl.exe" -sSL --fail --retry 3 -o "$TEMP\PrimorionWebView2.exe" "https://go.microsoft.com/fwlink/p/?LinkId=2124703"'
    Pop $R6
    ; Only what Microsoft signed is opened.
    ${If} $R6 = 0
      nsExec::Exec `"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoLogo -NoProfile -NonInteractive -Command "$$a = Get-AuthenticodeSignature -LiteralPath (Join-Path $$env:TEMP 'PrimorionWebView2.exe'); if ($$a.Status -ne 'Valid' -or $$a.SignerCertificate.Subject -notmatch 'O=Microsoft Corporation') { exit 1 }"`
      Pop $R6
    ${EndIf}
    ${If} $R6 != 0
      Delete "$TEMP\PrimorionWebView2.exe"
    ${EndIf}
    ${If} ${FileExists} "$TEMP\PrimorionWebView2.exe"
      ExecWait '"$TEMP\PrimorionWebView2.exe" /silent /install' $R6
      ; It may answer before the end.
      StrCpy $R9 0
      ${Do}
        !insertmacro LER_WEBVIEW2
        ${If} $R5 != ""
          ${ExitDo}
        ${EndIf}
        IntOp $R9 $R9 + 1
        Sleep 1000
      ${LoopUntil} $R9 > 90
      Delete "$TEMP\PrimorionWebView2.exe"
    ${EndIf}
  ${EndIf}
!macroend
; Each kind of file has its own picture. Tauri gives all of them the one of the program.
!macro ICONE TIPO
  WriteRegStr SHCTX "Software\Classes\Primorion.${TIPO}\DefaultIcon" "" "$INSTDIR\icones\${TIPO}.ico,0"
  ; The right click also offers Editar, in the Notepad. The double click still opens the Primorion.
  WriteRegStr SHCTX "Software\Classes\Primorion.${TIPO}\shell\edit" "" "Editar"
  WriteRegStr SHCTX "Software\Classes\Primorion.${TIPO}\shell\open" "" "Abrir no Primorion"
  WriteRegStr SHCTX "Software\Classes\Primorion.${TIPO}\shell\edit\command" "" '"$WINDIR\notepad.exe" "%1"'
!macroend
!macro TIRAR_TIPO TIPO
  DeleteRegKey SHCTX "Software\Classes\Primorion.${TIPO}"
!macroend
!macro NSIS_HOOK_POSTINSTALL
  ; The number alone does not say that it is a test: the next installer reads it here.
  !ifdef TESTE
    WriteRegStr SHCTX "${UNINSTKEY}" "PrimorionTeste" "${TESTE}"
  !else
    DeleteRegValue SHCTX "${UNINSTKEY}" "PrimorionTeste"
  !endif
  !insertmacro GARANTIR_WEBVIEW2
  !insertmacro DIZER "Criando os atalhos e ligando os arquivos do Primorion a ele..."
  !insertmacro ICONE tema
  !insertmacro ICONE agente
  !insertmacro ICONE skill
  !insertmacro ICONE fluxo
  ; Tells Windows to draw the files again.
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
  ; There is nothing to read when it ends: the last page comes by itself.
  SetAutoClose true
  ReadRegStr $R8 HKCU "${MANUKEY}\${ANTIGO}" ""
  ${If} $R8 != ""
    ${If} ${FileExists} "$SMPROGRAMS\${ANTIGO}.lnk"
      Delete "$SMPROGRAMS\${ANTIGO}.lnk"
      CreateShortcut "$SMPROGRAMS\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
      !insertmacro SetLnkAppUserModelId "$SMPROGRAMS\${PRODUCTNAME}.lnk"
    ${EndIf}
    ${If} ${FileExists} "$DESKTOP\${ANTIGO}.lnk"
      Delete "$DESKTOP\${ANTIGO}.lnk"
      CreateShortcut "$DESKTOP\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe"
      !insertmacro SetLnkAppUserModelId "$DESKTOP\${PRODUCTNAME}.lnk"
    ${EndIf}
    DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\${ANTIGO}"
    DeleteRegKey HKCU "${MANUKEY}\${ANTIGO}"
  ${EndIf}
!macroend
!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro CheckIfAppIsRunning "${MAINBINARYNAME}.exe" "${PRODUCTNAME}"
  !insertmacro ESPERAR_SERVIDOR
!macroend
!macro NSIS_HOOK_POSTUNINSTALL
  ; Only when the person marks the box of the uninstaller, and never while a new version is being installed.
  ${If} $DeleteAppDataCheckboxState = 1
  ${AndIf} $UpdateMode <> 1
    SetShellVarContext current
    RMDir /r "$LOCALAPPDATA\AgentHarness"
  ${EndIf}
  !insertmacro TIRAR_TIPO tema
  !insertmacro TIRAR_TIPO agente
  !insertmacro TIRAR_TIPO skill
  !insertmacro TIRAR_TIPO fluxo
  RMDir /r "$INSTDIR\recursos"
  RMDir /r "$INSTDIR\icones"
  RMDir "$INSTDIR"
!macroend
