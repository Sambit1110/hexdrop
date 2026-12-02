; Hexdrop's right-click menu in File Explorer, for the current user only (HKCU), so no admin rights
; are needed and nothing changes which app opens a file. Removed again on uninstall.

!macro NSIS_HOOK_POSTINSTALL
  WriteRegStr HKCU "Software\Classes\*\shell\Hexdrop" "MUIVerb" "Hexdrop"
  WriteRegStr HKCU "Software\Classes\*\shell\Hexdrop" "Icon" "$INSTDIR\hexdrop.exe,0"
  WriteRegStr HKCU "Software\Classes\*\shell\Hexdrop" "SubCommands" ""
  WriteRegStr HKCU "Software\Classes\*\shell\Hexdrop\shell\1compress" "MUIVerb" "Compress"
  WriteRegStr HKCU "Software\Classes\*\shell\Hexdrop\shell\1compress\command" "" '"$INSTDIR\hexdrop.exe" --action compress "%1"'
  WriteRegStr HKCU "Software\Classes\*\shell\Hexdrop\shell\2pdf" "MUIVerb" "Convert to PDF"
  WriteRegStr HKCU "Software\Classes\*\shell\Hexdrop\shell\2pdf\command" "" '"$INSTDIR\hexdrop.exe" --action to-pdf "%1"'
  WriteRegStr HKCU "Software\Classes\*\shell\Hexdrop\shell\3open" "MUIVerb" "Open in Hexdrop"
  WriteRegStr HKCU "Software\Classes\*\shell\Hexdrop\shell\3open\command" "" '"$INSTDIR\hexdrop.exe" "%1"'
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  DeleteRegKey HKCU "Software\Classes\*\shell\Hexdrop"
!macroend
