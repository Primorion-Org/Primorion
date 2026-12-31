; The pages of the installer of the Primorion, with the same face of the box that installs the items: the picture at the
; left, in every page, and one thing at a time at the right. They only choose the folder and the shortcut and show the
; progress: what is installed, and how, is in the section of the model.
InstProgressFlags smooth
!include nsDialogs.nsh
!include WinMessages.nsh
!define LADO 236
!define LARGURA 760
!define ALTURA 500
; The light and the dark: text, quieter text and paper.
!define TINTA_CLARO 0x111827
!define APAGADO_CLARO 0x5B6475
!define PAPEL_CLARO 0xFFFFFF
!define TINTA_ESCURO 0xE6E8EA
!define APAGADO_ESCURO 0xA9ADB3
!define PAPEL_ESCURO 0x1E1F22
Var Escuro
Var Ordem
Var DitaDaqui
!macro CORES JANELA COR
  ${If} $Escuro = 1
    SetCtlColors ${JANELA} ${${COR}_ESCURO} ${PAPEL_ESCURO}
  ${Else}
    SetCtlColors ${JANELA} ${${COR}_CLARO} ${PAPEL_CLARO}
  ${EndIf}
!macroend
; The buttons and the fields that Windows draws, also in the dark.
!macro VESTIR JANELA TEMA
  ${If} $Escuro = 1
    System::Call 'uxtheme::SetWindowTheme(p ${JANELA}, w "${TEMA}", p 0)'
  ${EndIf}
!macroend
; The choice made in the Primorion, light or dark. Windows only decides on the first time, or when the person chose to follow it.
Function EscolherModo
  StrCpy $Escuro 0
  StrCpy $R1 ""
  ${If} ${FileExists} "$LOCALAPPDATA\AgentHarness\tema"
    ClearErrors
    FileOpen $R0 "$LOCALAPPDATA\AgentHarness\tema" r
    ${IfNot} ${Errors}
      FileRead $R0 $R1 16
      FileClose $R0
    ${EndIf}
  ${EndIf}
  StrCpy $R2 $R1 4
  StrCpy $R3 $R1 5
  ${If} $R2 == "dark"
    StrCpy $Escuro 1
  ${ElseIf} $R3 != "light"
    ClearErrors
    ReadRegDWORD $R1 HKCU "Software\Microsoft\Windows\CurrentVersion\Themes\Personalize" "AppsUseLightTheme"
    ${IfNot} ${Errors}
    ${AndIf} $R1 = 0
      StrCpy $Escuro 1
    ${EndIf}
  ${EndIf}
  ${If} $Escuro = 1
    ; SetPreferredAppMode has only a number. A Windows without it keeps the light buttons.
    System::Call 'uxtheme::#135(i 2)'
    System::Call '*(i 1) p .r9'
    System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 19, p r9, i 4)'
    System::Call 'dwmapi::DwmSetWindowAttribute(p $HWNDPARENT, i 20, p r9, i 4)'
    System::Free $9
  ${EndIf}
FunctionEnd
Var Dpi
Var Lado
Var LadoImagem
Var FonteTitulo
Var FonteTexto
Var FonteForte
Var VersaoDaqui
Var Atalho
Var CampoPasta
Var CampoAtalho
Var CampoAbrir
Var Aberto

; Measures in pixels of a screen at 100%, turned into the ones of this screen.
!macro PX VALOR SAI
  IntOp ${SAI} ${VALOR} * $Dpi
  IntOp ${SAI} ${SAI} / 96
!macroend
!macro POR JANELA X Y L A
  !insertmacro PX ${X} $R1
  !insertmacro PX ${Y} $R2
  !insertmacro PX ${L} $R3
  !insertmacro PX ${A} $R4
  System::Call 'user32::SetWindowPos(p ${JANELA}, p 0, i R1, i R2, i R3, i R4, i 0x14)'
!macroend

!macro ESCONDER ID
  GetDlgItem $0 $HWNDPARENT ${ID}
  ShowWindow $0 ${SW_HIDE}
!macroend

Function Lado
  ; $R0: abrir, copiar or pronto. The picture drawn for the nearest size is taken, so that the text in it stays sharp.
  StrCpy $R5 100
  ${If} $Dpi >= 168
    StrCpy $R5 200
  ${ElseIf} $Dpi >= 132
    StrCpy $R5 150
  ${ElseIf} $Dpi >= 108
    StrCpy $R5 125
  ${EndIf}
  !insertmacro PX ${LADO} $R1
  !insertmacro PX ${ALTURA} $R2
  System::Call 'user32::LoadImage(p 0, t "$PLUGINSDIR\$R0-$R5.bmp", i 0, i R1, i R2, i 0x10) p .R6'
  SendMessage $Lado ${STM_SETIMAGE} 0 $R6
  ${If} $LadoImagem P<> 0
    System::Call 'gdi32::DeleteObject(p $LadoImagem)'
  ${EndIf}
  StrCpy $LadoImagem $R6
FunctionEnd

; Once, when the window is created: its size, the white behind, the picture and the place of the buttons.
Function JanelaPronta
  InitPluginsDir
  Call EscolherModo
  File "/oname=$PLUGINSDIR\abrir-100.bmp" "${AQUI}/imagens/abrir-100.bmp"
  File "/oname=$PLUGINSDIR\abrir-125.bmp" "${AQUI}/imagens/abrir-125.bmp"
  File "/oname=$PLUGINSDIR\abrir-150.bmp" "${AQUI}/imagens/abrir-150.bmp"
  File "/oname=$PLUGINSDIR\abrir-200.bmp" "${AQUI}/imagens/abrir-200.bmp"
  File "/oname=$PLUGINSDIR\copiar-100.bmp" "${AQUI}/imagens/copiar-100.bmp"
  File "/oname=$PLUGINSDIR\copiar-125.bmp" "${AQUI}/imagens/copiar-125.bmp"
  File "/oname=$PLUGINSDIR\copiar-150.bmp" "${AQUI}/imagens/copiar-150.bmp"
  File "/oname=$PLUGINSDIR\copiar-200.bmp" "${AQUI}/imagens/copiar-200.bmp"
  File "/oname=$PLUGINSDIR\pronto-100.bmp" "${AQUI}/imagens/pronto-100.bmp"
  File "/oname=$PLUGINSDIR\pronto-125.bmp" "${AQUI}/imagens/pronto-125.bmp"
  File "/oname=$PLUGINSDIR\pronto-150.bmp" "${AQUI}/imagens/pronto-150.bmp"
  File "/oname=$PLUGINSDIR\pronto-200.bmp" "${AQUI}/imagens/pronto-200.bmp"
  ; Windows before the 1607 has no answer for one window, so the one of the screen is used.
  System::Call 'user32::GetDpiForWindow(p $HWNDPARENT) i .s'
  Pop $Dpi
  ${If} $Dpi == "error"
  ${OrIf} $Dpi < 96
    System::Call 'user32::GetDC(p 0) p .R1'
    System::Call 'gdi32::GetDeviceCaps(p R1, i 88) i .R2'
    System::Call 'user32::ReleaseDC(p 0, p R1)'
    StrCpy $Dpi $R2
  ${EndIf}
  ${If} $Dpi < 96
    StrCpy $Dpi 96
  ${EndIf}
  !insertmacro PX 21 $R1
  !insertmacro PX 14 $R2
  System::Call 'gdi32::CreateFont(i -$R1, i 0, i 0, i 0, i 600, i 0, i 0, i 0, i 1, i 0, i 0, i 5, i 0, t "Segoe UI Semibold") p .s'
  Pop $FonteTitulo
  System::Call 'gdi32::CreateFont(i -$R2, i 0, i 0, i 0, i 400, i 0, i 0, i 0, i 1, i 0, i 0, i 5, i 0, t "Segoe UI") p .s'
  Pop $FonteTexto
  System::Call 'gdi32::CreateFont(i -$R2, i 0, i 0, i 0, i 600, i 0, i 0, i 0, i 1, i 0, i 0, i 5, i 0, t "Segoe UI Semibold") p .s'
  Pop $FonteForte

  ; What the frame of NSIS has and this one does not: header, lines and the note of who made the tool.
  !insertmacro ESCONDER 1034
  !insertmacro ESCONDER 1035
  !insertmacro ESCONDER 1036
  !insertmacro ESCONDER 1037
  !insertmacro ESCONDER 1038
  !insertmacro ESCONDER 1039
  !insertmacro ESCONDER 1045
  !insertmacro ESCONDER 1256
  !insertmacro ESCONDER 1028
  !insertmacro ESCONDER 1046
  !insertmacro CORES $HWNDPARENT TINTA

  ; The size of the inside, plus the frame of this Windows, in the middle of the screen.
  !insertmacro PX ${LARGURA} $R1
  !insertmacro PX ${ALTURA} $R2
  System::Call 'user32::GetWindowRect(p $HWNDPARENT, @ r9)'
  System::Call '*$9(i .R3, i .R4, i .R5, i .R6)'
  System::Call 'user32::GetClientRect(p $HWNDPARENT, @ r9)'
  System::Call '*$9(i, i, i .R7, i .R8)'
  IntOp $R5 $R5 - $R3
  IntOp $R5 $R5 - $R7
  IntOp $R6 $R6 - $R4
  IntOp $R6 $R6 - $R8
  IntOp $R1 $R1 + $R5
  IntOp $R2 $R2 + $R6
  System::Call 'user32::GetSystemMetrics(i 0) i .R3'
  System::Call 'user32::GetSystemMetrics(i 1) i .R4'
  IntOp $R3 $R3 - $R1
  IntOp $R3 $R3 / 2
  IntOp $R4 $R4 - $R2
  IntOp $R4 $R4 / 2
  System::Call 'user32::SetWindowPos(p $HWNDPARENT, p 0, i R3, i R4, i R1, i R2, i 0x14)'

  !insertmacro PX ${LADO} $R1
  !insertmacro PX ${ALTURA} $R2
  System::Call 'user32::CreateWindowEx(i 0, t "STATIC", t "", i 0x5000000E, i 0, i 0, i R1, i R2, p $HWNDPARENT, p 0, p 0, p 0) p .s'
  Pop $Lado
  StrCpy $LadoImagem 0
  StrCpy $R0 "abrir"
  Call Lado

  GetDlgItem $0 $HWNDPARENT 1018
  !insertmacro POR $0 268 34 460 384
  ; NSIS shows the button of going back again in each page. Out of the window, it does not matter.
  GetDlgItem $0 $HWNDPARENT 3
  !insertmacro POR $0 -900 -900 10 10
  GetDlgItem $0 $HWNDPARENT 1
  !insertmacro VESTIR $0 "DarkMode_Explorer"
  !insertmacro CORES $0 TINTA
  !insertmacro POR $0 606 442 122 34
  SendMessage $0 ${WM_SETFONT} $FonteForte 1
  GetDlgItem $0 $HWNDPARENT 2
  !insertmacro VESTIR $0 "DarkMode_Explorer"
  !insertmacro CORES $0 TINTA
  !insertmacro POR $0 500 442 96 34
  SendMessage $0 ${WM_SETFONT} $FonteTexto 1
FunctionEnd

!macro TEXTO X Y L A FONTE COR PALAVRAS
  !insertmacro PX ${X} $R1
  !insertmacro PX ${Y} $R2
  !insertmacro PX ${L} $R3
  !insertmacro PX ${A} $R4
  nsDialogs::CreateControl "STATIC" ${DEFAULT_STYLES}|${SS_NOPREFIX} 0 $R1 $R2 $R3 $R4 "${PALAVRAS}"
  Pop $0
  SendMessage $0 ${WM_SETFONT} ${FONTE} 1
  !insertmacro CORES $0 ${COR}
!macroend
!macro CAIXINHA Y PALAVRAS SAI AOCLICAR
  !insertmacro PX ${Y} $R2
  !insertmacro PX 460 $R3
  !insertmacro PX 24 $R4
  nsDialogs::CreateControl "BUTTON" ${DEFAULT_STYLES}|${WS_TABSTOP}|${BS_AUTOCHECKBOX} 0 0 $R2 $R3 $R4 "${PALAVRAS}"
  Pop ${SAI}
  SendMessage ${SAI} ${WM_SETFONT} $FonteTexto 1
  !insertmacro CORES ${SAI} TINTA
  ; In the dark, Windows would write these words in black: they go beside the box, which keeps them for who hears the screen.
  ${If} $Escuro = 1
    !insertmacro VESTIR ${SAI} "DarkMode_Explorer"
    !insertmacro POR ${SAI} 0 ${Y} 18 24
    !insertmacro PX 24 $R1
    !insertmacro PX ${Y} $R2
    IntOp $R2 $R2 + 2
    !insertmacro PX 430 $R3
    !insertmacro PX 22 $R4
    nsDialogs::CreateControl "STATIC" ${DEFAULT_STYLES}|${SS_NOPREFIX}|${SS_NOTIFY} 0 $R1 $R2 $R3 $R4 "${PALAVRAS}"
    Pop $0
    SendMessage $0 ${WM_SETFONT} $FonteTexto 1
    !insertmacro CORES $0 TINTA
    ${NSD_OnClick} $0 ${AOCLICAR}
  ${EndIf}
!macroend
!macro TROCAR CAIXA
  Pop $0
  SendMessage ${CAIXA} ${BM_GETCHECK} 0 0 $0
  IntOp $0 1 - $0
  SendMessage ${CAIXA} ${BM_SETCHECK} $0 0
!macroend
Function TrocarAtalho
  !insertmacro TROCAR $CampoAtalho
FunctionEnd
Function TrocarAbrir
  !insertmacro TROCAR $CampoAbrir
FunctionEnd
!macro BOTAO ID PALAVRAS
  GetDlgItem $0 $HWNDPARENT ${ID}
  SendMessage $0 ${WM_SETTEXT} 0 "STR:${PALAVRAS}"
!macroend

; --- First page: what it is, where it goes and one button ---
Page custom Inicio InicioSai
Function Inicio
  ${IfThen} $PassiveMode = 1 ${|} Abort ${|}
  StrCpy $R0 "abrir"
  Call Lado
  ReadRegStr $VersaoDaqui SHCTX "${UNINSTKEY}" "DisplayVersion"
  ReadRegStr $R8 SHCTX "${UNINSTKEY}" "PrimorionTeste"
  ; An installer from before this mark does not take it away, but it empties this folder: without the note, the mark is of another build.
  ${IfNot} ${FileExists} "$INSTDIR\recursos\harness\montagem.json"
    StrCpy $R8 ""
  ${EndIf}
  StrCpy $DitaDaqui $VersaoDaqui
  ${If} $R8 != ""
    StrCpy $DitaDaqui "$VersaoDaqui, em teste $R8"
  ${EndIf}
  ; 0: the same number. 1: this one is newer. 2: the one that is here is newer.
  StrCpy $Ordem 1
  ${If} $VersaoDaqui != ""
    ${VersionCompare} "${VERSION}" "$VersaoDaqui" $Ordem
  ${EndIf}
  nsDialogs::Create 1018
  Pop $0
  !insertmacro CORES $0 TINTA
  ; Whether it is open now. Then the page says what happens to it, and the button too.
  nsis_tauri_utils::FindProcessCurrentUser "${MAINBINARYNAME}.exe"
  Pop $Aberto
  ${If} $VersaoDaqui == ""
    !insertmacro TEXTO 0 0 460 32 $FonteTitulo TINTA "Instalar o Primorion"
    !insertmacro BOTAO 1 "Instalar"
  ${ElseIf} $Ordem = 0
    !insertmacro TEXTO 0 0 460 32 $FonteTitulo TINTA "Instalar de novo"
    !insertmacro BOTAO 1 "Instalar"
  ${ElseIf} $Ordem = 2
    !insertmacro TEXTO 0 0 460 32 $FonteTitulo TINTA "Trocar pela ${VERSION}"
    !insertmacro BOTAO 1 "Trocar"
  ${Else}
    !insertmacro TEXTO 0 0 460 32 $FonteTitulo TINTA "Atualizar o Primorion"
    !insertmacro BOTAO 1 "Atualizar"
  ${EndIf}
  ${If} $VersaoDaqui == ""
    !insertmacro TEXTO 0 36 460 22 $FonteTexto APAGADO "Versão ${VERSAO_DITA}, grátis e de código aberto."
    !insertmacro TEXTO 0 76 460 64 $FonteTexto TINTA "Suas IAs planejam, programam, testam e revisam. Você acompanha e aprova. Ele usa as IAs que você já tem."
  ${ElseIf} $Ordem = 0
  ${AndIf} $DitaDaqui != "${VERSAO_DITA}"
    !insertmacro TEXTO 0 36 460 22 $FonteTexto APAGADO "Da $DitaDaqui para a ${VERSAO_DITA}."
    !insertmacro TEXTO 0 76 460 64 $FonteTexto TINTA "O número é o mesmo, mas o programa é outro. Seus projetos e configurações continuam como estão."
  ${ElseIf} $Ordem = 0
    !insertmacro TEXTO 0 36 460 22 $FonteTexto APAGADO "A versão ${VERSAO_DITA} já está neste computador."
    !insertmacro TEXTO 0 76 460 64 $FonteTexto TINTA "Instalar de novo conserta arquivos do programa. Seus projetos e configurações continuam como estão."
  ${ElseIf} $Ordem = 2
    !insertmacro TEXTO 0 36 460 22 $FonteTexto APAGADO "A sua é a $DitaDaqui, mais nova. Esta é a ${VERSAO_DITA}."
    !insertmacro TEXTO 0 76 460 64 $FonteTexto TINTA "O programa é trocado pelo de número menor. Seus projetos e configurações continuam como estão."
  ${Else}
    !insertmacro TEXTO 0 36 460 22 $FonteTexto APAGADO "Da $DitaDaqui para a ${VERSAO_DITA}."
    !insertmacro TEXTO 0 76 460 64 $FonteTexto TINTA "Seus projetos e configurações continuam como estão."
  ${EndIf}
  ${If} $Aberto = 0
    !insertmacro TEXTO 0 298 460 22 $FonteForte TINTA "O Primorion está aberto"
    !insertmacro TEXTO 0 320 460 44 $FonteTexto APAGADO "Ele fecha quando você clicar no botão. Se um agente estiver trabalhando, a etapa dele para e continua quando você abrir de novo."
    ${If} $VersaoDaqui == ""
    ${OrIf} $Ordem = 0
      !insertmacro BOTAO 1 "Fechar e instalar"
    ${ElseIf} $Ordem = 2
      !insertmacro BOTAO 1 "Fechar e trocar"
    ${Else}
      !insertmacro BOTAO 1 "Fechar e atualizar"
    ${EndIf}
    GetDlgItem $0 $HWNDPARENT 1
    !insertmacro POR $0 572 442 156 34
    GetDlgItem $0 $HWNDPARENT 2
    !insertmacro POR $0 466 442 96 34
  ${Else}
    !insertmacro TEXTO 0 340 460 40 $FonteTexto APAGADO "Para tirar o programa depois, use Aplicativos, nas configurações do Windows."
  ${EndIf}
  !ifdef TESTE
    !insertmacro TEXTO 0 268 460 20 $FonteTexto APAGADO "Montagem de teste, não publicada: ${MONTAGEM}"
  !endif
  !insertmacro TEXTO 0 164 460 22 $FonteForte TINTA "Pasta do programa"
  !insertmacro PX 190 $R2
  !insertmacro PX 356 $R3
  !insertmacro PX 28 $R4
  nsDialogs::CreateControl "EDIT" ${DEFAULT_STYLES}|${WS_TABSTOP}|${ES_AUTOHSCROLL} ${WS_EX_CLIENTEDGE} 0 $R2 $R3 $R4 "$INSTDIR"
  Pop $CampoPasta
  SendMessage $CampoPasta ${WM_SETFONT} $FonteTexto 1
  !insertmacro VESTIR $CampoPasta "DarkMode_CFD"
  !insertmacro CORES $CampoPasta TINTA
  !insertmacro PX 366 $R1
  !insertmacro PX 94 $R3
  nsDialogs::CreateControl "BUTTON" ${DEFAULT_STYLES}|${WS_TABSTOP} 0 $R1 $R2 $R3 $R4 "Mudar..."
  Pop $1
  SendMessage $1 ${WM_SETFONT} $FonteTexto 1
  !insertmacro VESTIR $1 "DarkMode_Explorer"
  ${NSD_OnClick} $1 InicioPasta
  ${If} $VersaoDaqui != ""
    ; The program that is already here is the one replaced, so its folder is not a choice.
    EnableWindow $CampoPasta 0
    EnableWindow $1 0
  ${EndIf}
  !insertmacro CAIXINHA 240 "Criar um atalho na área de trabalho" $CampoAtalho TrocarAtalho
  ; In an update, who took the shortcut away does not get it back.
  ${If} $VersaoDaqui != ""
  ${AndIfNot} ${FileExists} "$DESKTOP\${PRODUCTNAME}.lnk"
    StrCpy $Atalho 0
  ${EndIf}
  ${If} $Atalho != 0
    SendMessage $CampoAtalho ${BM_SETCHECK} 1 0
  ${EndIf}
  !insertmacro BOTAO 2 "Cancelar"
  GetDlgItem $0 $HWNDPARENT 1
  ${NSD_SetFocus} $0
  nsDialogs::Show
FunctionEnd
Function InicioPasta
  Pop $0
  ${NSD_GetText} $CampoPasta $1
  nsDialogs::SelectFolderDialog "Escolha onde instalar o Primorion" $1
  Pop $1
  ${If} $1 != error
    ; Its own folder, so that nothing else is in the way when the program is replaced or removed.
    ${GetFileName} $1 $2
    ${If} $2 != "${PRODUCTNAME}"
      StrCpy $1 "$1\${PRODUCTNAME}"
    ${EndIf}
    ${NSD_SetText} $CampoPasta $1
  ${EndIf}
FunctionEnd
Function InicioSai
  SendMessage $CampoAtalho ${BM_GETCHECK} 0 0 $Atalho
  ${If} $VersaoDaqui == ""
    ${NSD_GetText} $CampoPasta $1
    StrCpy $2 $1 2 1
    ${If} $2 != ":\"
      MessageBox MB_ICONEXCLAMATION "Escolha uma pasta deste computador, como C:\Programas\Primorion."
      Abort
    ${EndIf}
    StrCpy $INSTDIR $1
  ${EndIf}
FunctionEnd

; --- The progress ---
Function Copiando
  StrCpy $R0 "copiar"
  Call Lado
  GetDlgItem $0 $HWNDPARENT 1
  ShowWindow $0 ${SW_HIDE}
  FindWindow $1 "#32770" "" $HWNDPARENT
  !insertmacro CORES $1 TINTA
  ; The page is born smaller than its place, and the list of the details would be cut.
  !insertmacro POR $1 268 34 460 384
  !insertmacro PX 32 $R2
  !insertmacro PX 460 $R3
  System::Call 'user32::CreateWindowEx(i 0, t "STATIC", t "Instalando o Primorion", i 0x50000080, i 0, i 0, i R3, i R2, p r1, p 0, p 0, p 0) p .r0'
  SendMessage $0 ${WM_SETFONT} $FonteTitulo 1
  !insertmacro CORES $0 TINTA
  !insertmacro PX 42 $R1
  !insertmacro PX 44 $R2
  System::Call 'user32::CreateWindowEx(i 0, t "STATIC", t "Preparando...", i 0x50000080, i 0, i R1, i R3, i R2, p r1, p 0, p 0, p 0) p .s'
  Pop $Andamento
  SendMessage $Andamento ${WM_SETFONT} $FonteTexto 1
  !insertmacro CORES $Andamento APAGADO
  ; The bar in the colour of the Primorion: without the look of Windows, that would keep it green.
  GetDlgItem $0 $1 1004
  System::Call 'uxtheme::SetWindowTheme(p r0, w " ", w " ")'
  System::Call 'user32::GetWindowLong(p r0, i -20) i .R1'
  IntOp $R1 $R1 & 0xFFFDFDFF
  System::Call 'user32::SetWindowLong(p r0, i -20, i R1)'
  System::Call 'user32::GetWindowLong(p r0, i -16) i .R1'
  IntOp $R1 $R1 & 0xFF7FFFFF
  System::Call 'user32::SetWindowLong(p r0, i -16, i R1)'
  SendMessage $0 0x409 0 0xEB6325
  ${If} $Escuro = 1
    SendMessage $0 0x2001 0 0x423D39
  ${Else}
    SendMessage $0 0x2001 0 0xF0E9E5
  ${EndIf}
  !insertmacro POR $0 0 92 460 8
  System::Call 'user32::SetWindowPos(p r0, p 0, i 0, i 0, i 0, i 0, i 0x37)'
  ; The names of the files as they are copied are only for who asks: NSIS opens the list and hides the button at the click.
  GetDlgItem $0 $1 1006
  !insertmacro POR $0 -900 -900 10 10
  GetDlgItem $0 $1 1027
  SendMessage $0 ${WM_SETTEXT} 0 "STR:Mostrar detalhes"
  SendMessage $0 ${WM_SETFONT} $FonteTexto 1
  !insertmacro VESTIR $0 "DarkMode_Explorer"
  !insertmacro CORES $0 TINTA
  !insertmacro POR $0 0 122 150 32
  GetDlgItem $0 $1 1016
  !insertmacro VESTIR $0 "DarkMode_Explorer"
  SendMessage $0 ${WM_SETFONT} $FonteTexto 1
  ${If} $Escuro = 1
    SendMessage $0 0x1001 0 0x2C2826
    SendMessage $0 0x1026 0 0x2C2826
    SendMessage $0 0x1024 0 0xEAE8E6
  ${Else}
    SendMessage $0 0x1001 0 0xFAF6F4
    SendMessage $0 0x1026 0 0xFAF6F4
    SendMessage $0 0x1024 0 0x271811
  ${EndIf}
  ; Without the sunken frame of old windows.
  System::Call 'user32::GetWindowLong(p r0, i -20) i .R1'
  IntOp $R1 $R1 & 0xFFFFFDFF
  System::Call 'user32::SetWindowLong(p r0, i -20, i R1)'
  !insertmacro POR $0 0 122 460 256
  !insertmacro PX 440 $R3
  SendMessage $0 0x101E 0 $R3
  !insertmacro ESCONDER 2
FunctionEnd

; --- The last page ---
Function Fim
  ${IfThen} $PassiveMode = 1 ${|} Abort ${|}
  ${If} $Atalho = 1
    Call CreateOrUpdateDesktopShortcut
  ${EndIf}
  StrCpy $R0 "pronto"
  Call Lado
  nsDialogs::Create 1018
  Pop $0
  !insertmacro CORES $0 TINTA
  !insertmacro TEXTO 0 0 460 32 $FonteTitulo TINTA "Tudo pronto"
  !insertmacro TEXTO 0 36 460 22 $FonteTexto APAGADO "O Primorion ${VERSAO_DITA} está instalado."
  ${If} $VersaoDaqui == ""
    !insertmacro TEXTO 0 76 460 64 $FonteTexto TINTA "Na primeira abertura, ele ajuda a ligar as suas IAs e a escolher o primeiro projeto. Dá para pular e só olhar."
  ${Else}
    !insertmacro TEXTO 0 76 460 64 $FonteTexto TINTA "O que mudou nesta versão está em Novidades, no rodapé do menu."
  ${EndIf}
  !insertmacro CAIXINHA 160 "Abrir o Primorion agora" $CampoAbrir TrocarAbrir
  SendMessage $CampoAbrir ${BM_SETCHECK} 1 0
  !insertmacro BOTAO 1 "Concluir"
  GetDlgItem $0 $HWNDPARENT 2
  ShowWindow $0 ${SW_HIDE}
  GetDlgItem $0 $HWNDPARENT 1
  EnableWindow $0 1
  ShowWindow $0 ${SW_SHOW}
  ${NSD_SetFocus} $0
  nsDialogs::Show
FunctionEnd
Function FimSai
  SendMessage $CampoAbrir ${BM_GETCHECK} 0 0 $0
  ${If} $0 = 1
    Call RunMainBinary
  ${EndIf}
FunctionEnd
