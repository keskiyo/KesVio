!define MUI_HEADERIMAGE_RIGHT
!define MUI_WELCOMEPAGE_TITLE "Install KesVio"
!define MUI_WELCOMEPAGE_TEXT "Find, organize and launch your Windows apps in one place.$\r$\n$\r$\nSelect Next to continue."
!define MUI_FINISHPAGE_TITLE "KesVio is ready"
!define MUI_FINISHPAGE_TEXT "Setup is complete. Select Finish to close this window."
!define MUI_FINISHPAGE_RUN_TEXT "Open KesVio"

!macro NSIS_HOOK_PREINSTALL
  SetShellVarContext current
  Push $R0
  Push $R1
  Push $R2
  Push $R3
  Push $R4
  GetFullPathName $R3 "$INSTDIR"
  ${If} $R3 == ""
    MessageBox MB_ICONSTOP "Unable to verify the installation folder. Choose a different folder." /SD IDOK
    Abort
  ${EndIf}
  !insertmacro KesVioCheckProfile "$LOCALAPPDATA\${BUNDLEID}"
  !insertmacro KesVioCheckProfile "$APPDATA\${BUNDLEID}"
  Pop $R4
  Pop $R3
  Pop $R2
  Pop $R1
  Pop $R0
  ${If} $UpdateMode = 1
  ${AndIfNot} ${Silent}
    !insertmacro MUI_HEADER_TEXT "Updating KesVio" "Please wait while the new version is installed."
  ${EndIf}
!macroend

; Startup registration belongs to the installer and to Windows, never to the running program.
;
; A program that writes an HKCU Run value from its own .exe while it runs is exactly what
; Kaspersky's proactive defence module scores, and it returns PDM:Trojan.Win32.Generic for an
; unsigned binary with no reputation. The running program therefore has no startup-registration
; API at all, and `scripts/verify-platform-boundaries.ps1` fails the build if one appears in Rust.
;
; A fresh install creates the Startup shortcut and immediately marks it *disabled* in
; StartupApproved, so KesVio appears in Settings -> Apps -> Startup switched off. The entry has to
; exist before Windows will list it; writing the shortcut alone would silently turn autostart on
; for everybody, and writing only the approval value would list nothing. The 12-byte payload is the
; shape Explorer itself writes: byte 0 is 0x03 for disabled (0x02 is enabled) and the rest is the
; zeroed timestamp. Once the user flips the switch, Explorer rewrites that value, which is why the
; guards below must never run it again.
;
; Both hooks are guarded with `$UpdateMode <> 1`, and the guards depend on each other. An update
; runs the *old* uninstaller with /UPDATE before the new installer, so an unguarded uninstall hook
; would delete the shortcut that the guarded install hook then refuses to recreate — autostart
; would switch itself off on every update. Guarding both leaves an update from touching either the
; shortcut or the user's on/off choice.
;
; A setup.exe run by hand over an existing installation is not an update (`$UpdateMode` is 0), and
; the Settings switch has meanwhile been writing the same approval value. The install hook
; therefore writes the disabled payload only when no `KesVio.lnk` value exists yet, which is what
; makes a fresh install and a reinstall differ: the first one lands switched off, the second keeps
; the user's choice. NSIS has no ReadRegBin, so presence is established by enumerating the key's
; value names. The shortcut itself is always (re)created; its target is the same executable.
;
; The reinstall page's default choice runs the old uninstaller first, and the installer hands it
; `_?=<dir>` so it runs in place — a parameter a user-started uninstall from Apps & features never
; carries. The uninstall hook keeps the shortcut and the approval value when that parameter is
; present, so a manual upgrade through that path also preserves the choice from this version on.
; Uninstallers shipped before this rule still delete both, and the install hook then registers
; the entry disabled again.
;
; The legacy Run value is deleted on every install, including updates. Tauri's own uninstall
; section already deletes it, but skips that when updating, so the upgrade path needs this.
;
; Local data is owned by Tauri's explicit data removal option.
; Legacy files beside the executable can belong to another account. Preserve them.
;
; The running program records where it lives under HKCU\Software\<publisher>\<product>, from
; `platform::windows::registry::install_registry::sync_install_dir`. Nothing in Tauri's uninstall
; section knows that key exists, so a plain uninstall used to leave it behind — a remnant the
; Microsoft Store certification "uninstall cleanly" test looks for. The publisher key is removed
; only with /ifempty, because another product from the same publisher may still own it.

!define KESVIO_STARTUP_APPROVED \
  "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\StartupFolder"

; The product name is defined by the generated installer after this file is included, so the
; value name arrives on the stack instead of through `${PRODUCTNAME}`, which a Function body
; would read as a literal at include time.
Var KesVioStartupApprovalExists

Function KesVioReadStartupApproval
  Exch $2
  Push $0
  Push $1
  StrCpy $KesVioStartupApprovalExists 0
  StrCpy $0 0
  kesvio_approval_next:
    ClearErrors
    EnumRegValue $1 HKCU "${KESVIO_STARTUP_APPROVED}" $0
    ${If} ${Errors}
      Goto kesvio_approval_done
    ${EndIf}
    ${If} $1 == $2
      StrCpy $KesVioStartupApprovalExists 1
      Goto kesvio_approval_done
    ${EndIf}
    IntOp $0 $0 + 1
    Goto kesvio_approval_next
  kesvio_approval_done:
  Pop $1
  Pop $0
  Pop $2
FunctionEnd

!macro KesVioCheckProfile DIR
  GetFullPathName $R0 "${DIR}"
  ${If} $R0 == ""
    StrCpy $R0 "${DIR}"
    ClearErrors
  ${EndIf}
  StrCpy $R0 "$R0\"
  StrLen $R1 $R0
  StrCpy $R2 "$R3\" $R1
  StrLen $R1 "$R3\"
  StrCpy $R4 $R0 $R1
  ${If} $R2 == $R0
  ${OrIf} $R4 == "$R3\"
    MessageBox MB_ICONSTOP "Choose an installation folder outside the KesVio data folders." /SD IDOK
    Abort
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTINSTALL
  SetShellVarContext current
  ${If} $UpdateMode = 1
    WriteRegStr HKCU "Software\${MANUFACTURER}\${PRODUCTNAME}" "StorageUpgrade" "$INSTDIR"
  ${Else}
    DeleteRegValue HKCU "Software\${MANUFACTURER}\${PRODUCTNAME}" "StorageUpgrade"
  ${EndIf}
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "${PRODUCTNAME}"
  ${If} $UpdateMode <> 1
    CreateShortcut "$SMSTARTUP\${PRODUCTNAME}.lnk" "$INSTDIR\${MAINBINARYNAME}.exe" "--autostart"
    Push "${PRODUCTNAME}.lnk"
    Call KesVioReadStartupApproval
    ${If} $KesVioStartupApprovalExists = 0
      WriteRegBin HKCU "${KESVIO_STARTUP_APPROVED}" "${PRODUCTNAME}.lnk" "030000000000000000000000"
    ${EndIf}
  ${EndIf}
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    SetShellVarContext current
    ClearErrors
    ${GetOptions} $CMDLINE "_?=" $R9
    ${If} ${Errors}
      Delete "$SMSTARTUP\${PRODUCTNAME}.lnk"
      DeleteRegValue HKCU "${KESVIO_STARTUP_APPROVED}" "${PRODUCTNAME}.lnk"
    ${EndIf}
    DeleteRegKey HKCU "Software\${MANUFACTURER}\${PRODUCTNAME}"
    DeleteRegKey /ifempty HKCU "Software\${MANUFACTURER}"
    RMDir /r "$LOCALAPPDATA\${BUNDLEID}\logs"
    ${If} $INSTDIR != ""
      RMDir "$INSTDIR"
    ${EndIf}
  ${EndIf}
!macroend
