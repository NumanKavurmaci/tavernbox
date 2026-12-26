; The installer that build.mjs makes. It installs for one user, so Windows asks
; for no administrator, and the game can write its saves (data) and settings
; (.env) next to itself. An update and the uninstaller leave both alone.
Unicode true
ManifestDPIAware true
RequestExecutionLevel user
SetCompressor /SOLID lzma

!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "x64.nsh"
!include "WinVer.nsh"
!include "FileFunc.nsh"

!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\Tavernbox"

Name "Tavernbox"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\Tavernbox"
InstallDirRegKey HKCU "Software\Tavernbox" "Folder"
BrandingText "Tavernbox ${VERSION}"

VIProductVersion "${NUMBERS}"
VIAddVersionKey "ProductName" "Tavernbox"
VIAddVersionKey "FileDescription" "Tavernbox Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "MIT"

!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_ABORTWARNING
!define MUI_COMPONENTSPAGE_NODESC
!define MUI_FINISHPAGE_RUN "$INSTDIR\Tavernbox.exe"

!insertmacro MUI_PAGE_WELCOME
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE CheckFolder
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_COMPONENTS
!insertmacro MUI_UNPAGE_INSTFILES

; The first one is used when Windows speaks neither.
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Turkish"

LangString GameName ${LANG_ENGLISH} "The game"
LangString GameName ${LANG_TURKISH} "Oyun"
LangString DesktopName ${LANG_ENGLISH} "Desktop shortcut"
LangString DesktopName ${LANG_TURKISH} "Masaüstü kısayolu"
LangString SavesName ${LANG_ENGLISH} "Also delete saved games and settings"
LangString SavesName ${LANG_TURKISH} "Kayıtlı oyunları ve ayarları da sil"
LangString Only64 ${LANG_ENGLISH} "Tavernbox needs a 64-bit Windows 10 or later."
LangString Only64 ${LANG_TURKISH} "Tavernbox için 64 bit Windows 10 ya da sonrası gerekir."
LangString IsOpen ${LANG_ENGLISH} "Tavernbox is open. Close the table and its window, wait a few seconds, then try again."
LangString IsOpen ${LANG_TURKISH} "Tavernbox açık. Masayı ve penceresini kapat, birkaç saniye bekle, sonra yeniden dene."
LangString NotEmpty ${LANG_ENGLISH} "There are other files in this folder. Choose an empty or a new folder."
LangString NotEmpty ${LANG_TURKISH} "Bu klasörde başka dosyalar var. Boş ya da yeni bir klasör seç."
LangString NotWritable ${LANG_ENGLISH} "This folder cannot be written to. Choose another one, for example in your own user folder."
LangString NotWritable ${LANG_TURKISH} "Bu klasöre yazılamıyor. Başka bir klasör seç, örneğin kendi kullanıcı klasöründe."

; Windows does not let a running program's file be opened for writing.
!macro WaitUntilClosed un
Function ${un}WaitUntilClosed
  again:
  ${IfNot} ${FileExists} "$INSTDIR\runtime\node.exe"
    Return
  ${EndIf}
  ClearErrors
  FileOpen $0 "$INSTDIR\runtime\node.exe" a
  ${IfNot} ${Errors}
    FileClose $0
    Return
  ${EndIf}
  MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(IsOpen)" /SD IDCANCEL IDRETRY again
  SetErrorLevel 2
  Quit
FunctionEnd
!macroend
!insertmacro WaitUntilClosed ""
!insertmacro WaitUntilClosed "un."

; What the installer put there. The rest of the folder belongs to the player.
!macro RemoveGame
  RMDir /r "$INSTDIR\apps"
  RMDir /r "$INSTDIR\node_modules"
  RMDir /r "$INSTDIR\runtime"
  RMDir /r "$INSTDIR\licenses"
  Delete "$INSTDIR\Tavernbox.exe"
  Delete "$INSTDIR\package.json"
  Delete "$INSTDIR\package-info.json"
  Delete "$INSTDIR\tsconfig.base.json"
  Delete "$INSTDIR\.env.example"
  Delete "$INSTDIR\LICENSE"
  Delete "$INSTDIR\README.txt"
  Delete "$INSTDIR\tr\OKU.txt"
  RMDir "$INSTDIR\tr"
  ; Where it was until 1.0.10.
  Delete "$INSTDIR\OKU.txt"
!macroend

; A folder may be used when it is new, empty, or already holds an installed Tavernbox:
; an update removes the old apps folder, which in any other folder could be somebody's work.
; $1 is the text to show, empty when the folder is fine.
Function LookAtFolder
  StrCpy $1 ""
  ${If} ${FileExists} "$INSTDIR\package-info.json"
  ${AndIf} ${FileExists} "$INSTDIR\Tavernbox.exe"
    Return
  ${EndIf}
  ${DirState} "$INSTDIR" $0
  ${If} $0 == 1
    ; What an uninstall left behind is the player's own, and may be taken up again.
    FindFirst $2 $3 "$INSTDIR\*.*"
    ${DoWhile} $3 != ""
      ${If} $3 != "."
      ${AndIf} $3 != ".."
      ${AndIf} $3 != "data"
      ${AndIf} $3 != ".env"
        StrCpy $1 "$(NotEmpty)"
      ${EndIf}
      FindNext $2 $3
    ${Loop}
    FindClose $2
  ${EndIf}
FunctionEnd

Function CheckFolder
  Call LookAtFolder
  ${If} $1 != ""
    MessageBox MB_OK|MB_ICONEXCLAMATION "$1"
    Abort
  ${EndIf}
  ClearErrors
  CreateDirectory "$INSTDIR"
  FileOpen $0 "$INSTDIR\.write-test" w
  ${If} ${Errors}
    MessageBox MB_OK|MB_ICONEXCLAMATION "$(NotWritable)"
    Abort
  ${EndIf}
  FileClose $0
  Delete "$INSTDIR\.write-test"
FunctionEnd

Function .onInit
  ${IfNot} ${RunningX64}
  ${OrIfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONSTOP "$(Only64)" /SD IDOK
    Abort
  ${EndIf}
FunctionEnd

Section "$(GameName)"
  SectionIn RO
  ; A silent install (/S) shows no page that would have checked the folder.
  ${If} ${Silent}
    Call LookAtFolder
    ${If} $1 != ""
      SetErrorLevel 3
      Quit
    ${EndIf}
  ${EndIf}
  Call WaitUntilClosed
  !insertmacro RemoveGame
  SetOutPath "$INSTDIR"
  File /r "${GAME}/*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\Tavernbox.lnk" "$INSTDIR\Tavernbox.exe"
  WriteRegStr HKCU "Software\Tavernbox" "Folder" "$INSTDIR"
  WriteRegStr HKCU "${KEY}" "DisplayName" "Tavernbox"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\Tavernbox.exe"
  WriteRegStr HKCU "${KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${KEY}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${KEY}" "EstimatedSize" ${SIZE_KB}
  WriteRegDWORD HKCU "${KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${KEY}" "NoRepair" 1
SectionEnd

Section "$(DesktopName)"
  CreateShortcut "$DESKTOP\Tavernbox.lnk" "$INSTDIR\Tavernbox.exe"
SectionEnd

Section "un.$(GameName)"
  SectionIn RO
  Call un.WaitUntilClosed
  !insertmacro RemoveGame
  Delete "$INSTDIR\Uninstall.exe"
  Delete "$SMPROGRAMS\Tavernbox.lnk"
  Delete "$DESKTOP\Tavernbox.lnk"
  DeleteRegKey HKCU "${KEY}"
  DeleteRegKey HKCU "Software\Tavernbox"
  SetOutPath "$TEMP"
  RMDir "$INSTDIR"
SectionEnd

; Off unless the player ticks it: saved games cannot be brought back.
Section /o "un.$(SavesName)"
  RMDir /r "$INSTDIR\data"
  Delete "$INSTDIR\.env"
  RMDir "$INSTDIR"
SectionEnd
