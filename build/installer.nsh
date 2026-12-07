; KIWI PDF Reader - custom installer steps (included by electron-builder).
;
; KIWI registers itself as an app that CAN open .pdf files, so it appears in
; "Open with" and in Settings > Apps > Default apps. It deliberately does NOT
; write the default value of "Software\Classes\.pdf" and never touches
; "UserChoice": the default PDF app only changes when the person chooses
; KIWI themselves in Windows Settings.

!define KIWI_PROGID "KIWI.Document.PDF"
!define KIWI_REGNAME "KIWI PDF Reader"
!define KIWI_CAPS "Software\KIWI PDF Reader\Capabilities"

!macro customInstall
  ; ProgID describing how KIWI opens a PDF
  WriteRegStr SHCTX "Software\Classes\${KIWI_PROGID}" "" "PDF Document"
  WriteRegStr SHCTX "Software\Classes\${KIWI_PROGID}" "FriendlyTypeName" "PDF Document"
  WriteRegStr SHCTX "Software\Classes\${KIWI_PROGID}\DefaultIcon" "" "$INSTDIR\resources\file-pdf.ico"
  WriteRegStr SHCTX "Software\Classes\${KIWI_PROGID}\shell" "" "open"
  WriteRegStr SHCTX "Software\Classes\${KIWI_PROGID}\shell\open" "FriendlyAppName" "KIWI PDF Reader"
  WriteRegStr SHCTX "Software\Classes\${KIWI_PROGID}\shell\open\command" "" '"$INSTDIR\KIWI.exe" "%1"'

  ; Offer KIWI in the "Open with" list for .pdf (does not make it the default)
  WriteRegNone SHCTX "Software\Classes\.pdf\OpenWithProgids" "${KIWI_PROGID}"

  ; "Applications" entry used by Open with
  WriteRegStr SHCTX "Software\Classes\Applications\KIWI.exe" "FriendlyAppName" "KIWI PDF Reader"
  WriteRegStr SHCTX "Software\Classes\Applications\KIWI.exe\SupportedTypes" ".pdf" ""
  WriteRegStr SHCTX "Software\Classes\Applications\KIWI.exe\DefaultIcon" "" "$INSTDIR\KIWI.exe,0"
  WriteRegStr SHCTX "Software\Classes\Applications\KIWI.exe\shell\open\command" "" '"$INSTDIR\KIWI.exe" "%1"'

  ; Capabilities + RegisteredApplications: lets Windows list KIWI on its own
  ; page in Settings > Apps > Default apps.
  WriteRegStr SHCTX "${KIWI_CAPS}" "ApplicationName" "KIWI PDF Reader"
  WriteRegStr SHCTX "${KIWI_CAPS}" "ApplicationDescription" "A simple, lightweight, open-source PDF reader."
  WriteRegStr SHCTX "${KIWI_CAPS}" "ApplicationIcon" "$INSTDIR\KIWI.exe,0"
  WriteRegStr SHCTX "${KIWI_CAPS}\FileAssociations" ".pdf" "${KIWI_PROGID}"
  WriteRegStr SHCTX "Software\RegisteredApplications" "${KIWI_REGNAME}" "${KIWI_CAPS}"

  ; Tell Explorer that associations changed
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0x1000, p 0, p 0)'
!macroend

!macro customUnInstall
  DeleteRegValue SHCTX "Software\RegisteredApplications" "${KIWI_REGNAME}"
  DeleteRegKey SHCTX "${KIWI_CAPS}"
  DeleteRegKey /ifempty SHCTX "Software\KIWI PDF Reader"
  DeleteRegValue SHCTX "Software\Classes\.pdf\OpenWithProgids" "${KIWI_PROGID}"
  DeleteRegKey SHCTX "Software\Classes\${KIWI_PROGID}"
  DeleteRegKey SHCTX "Software\Classes\Applications\KIWI.exe"
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0x1000, p 0, p 0)'
!macroend
