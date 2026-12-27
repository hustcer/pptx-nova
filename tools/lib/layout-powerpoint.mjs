// macOS only. Use PowerPoint's own New Slide and Reset commands on an isolated
// copy. The AppleScript dictionary exposes no equivalent to the ribbon Reset.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { constants, copyFileSync, mkdtempSync, rmdirSync, unlinkSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { fileSha256 } from '../../pptx-nova/scripts/lib/review/canonical-visual-evidence.mjs'

const script = `
on snapshot(pg)
 tell application "Microsoft PowerPoint"
  set snapshotText to ""
  repeat with j from 1 to count of shapes of pg
   set sh to shape j of pg
   set roleName to "textBox"
   if shape type of sh is shape type place holder then
    set roleName to placeholder type of place holder format of sh as string
   else if shape type of sh is not shape type text box then
    error "Unexpected shape type"
   end if
   set f to font of text range of text frame of sh
   set colorComponents to font color of f
   set snapshotText to snapshotText & linefeed & roleName & tab & (left position of sh) & tab & (top of sh) & tab & (width of sh) & tab & (height of sh) & tab & (font name of f as string) & tab & (font size of f) & tab & (item 1 of colorComponents as string) & tab & (item 2 of colorComponents as string) & tab & (item 3 of colorComponents as string)
  end repeat
  return snapshotText
 end tell
end snapshot

on run argv
 set {deckPath, windowName, operation, newTitle, newBody, themePath, pdfPath} to argv
 tell application "Microsoft PowerPoint"
  activate
  open POSIX file deckPath
  delay 1
  set deck to presentation (windowName & ".pptx")
  if (full name of deck as string) is not deckPath then error "Staged deck not active"
  try
   set pg to slide 1 of deck
   set resultText to (version as string) & my snapshot(pg)
   if operation is "reset" then
    repeat with j from 1 to count of shapes of pg
     set sh to shape j of pg
     set left position of sh to (left position of sh) + 36
     set top of sh to (top of sh) + 18
     set width of sh to (width of sh) - 36
    end repeat
    set resultText to resultText & linefeed & "---" & my snapshot(pg)
   end if
   if operation is "theme" then
    apply theme deck file name themePath
   else
    activate
    if (full name of active presentation as string) is not deckPath then error "Active deck changed"
    tell application "System Events" to tell process "Microsoft PowerPoint"
     set frontmost to true
     set ready to false
     repeat 25 times
      if frontmost and (exists window 1) then
       set ready to (name of window 1 is windowName or name of window 1 is (windowName & ".pptx"))
       if ready then exit repeat
      end if
      delay 0.2
     end repeat
     if not ready then error "Staged window not in front"
     if operation is "insert" then
      click menu item "New Slide" of menu "Insert" of menu bar 1
     else if operation is "reset" then
      tell tab group 1 of window 1
       if value of radio button "Home" is not 1 then click radio button "Home"
       click button "Reset" of group 2 of scroll area 1
      end tell
     else
      error "Unknown operation"
     end if
    end tell
   end if
   delay 0.6
   if operation is "insert" then
    set pg to slide 2 of deck
    set content of text range of text frame of shape 1 of pg to newTitle
    if (count of shapes of pg) is 2 then set content of text range of text frame of shape 2 of pg to newBody
   end if
   set resultText to resultText & linefeed & "---" & my snapshot(pg)
   if operation is "theme" then
    set marker to bullet format of paragraph format of text range of text frame of shape 2 of pg
    set markerText to "none"
    if visible of marker then set markerText to (font name of bullet font of marker as string) & tab & (bullet character of marker as string)
    set resultText to resultText & linefeed & "---" & linefeed & markerText
   end if
   save deck
   if operation is "theme" then save deck in POSIX file pdfPath as save as PDF
   close deck saving no
   return resultText
  on error msg number n
   close deck saving no
   error msg number n
  end try
 end tell
end run`

function snapshot(lines) {
  return lines.map((line) => {
    const [role, x, y, w, h, font, size, ...rgb] = line.split('\t')
    const number = (value) => Number(value.replace(',', '.'))
    assert.equal(rgb.length, 3)
    return {
      role: role.replace(/^placeholder type (title|body) placeholder$/, '$1'),
      box: [x, y, w, h].map(number),
      font,
      size: number(size),
      rgb: rgb.map(number),
    }
  })
}

export function exercisePowerPoint(input, output, operation, copy, theme) {
  const dir = mkdtempSync(
    join(homedir(), 'Library/Containers/com.microsoft.Powerpoint/Data/tmp/layout-'),
  )
  const name = basename(dir)
  const staged = join(dir, name + '.pptx')
  const pdf = join(dir, name + '.pdf')
  const hash = fileSha256(input)
  copyFileSync(input, staged, constants.COPYFILE_EXCL)
  assert.equal(fileSha256(staged), hash)
  const raw = execFileSync(
    '/usr/bin/osascript',
    ['-', staged, name, operation, copy.title, copy.body, theme, pdf],
    { input: script, encoding: 'utf8', timeout: 60000 },
  )
  // Keep the staged file for diagnosis if automation failed before closing it.
  copyFileSync(staged, output, constants.COPYFILE_EXCL)
  if (operation === 'theme') {
    copyFileSync(pdf, join(dirname(output), 'powerpoint.pdf'), constants.COPYFILE_EXCL)
    unlinkSync(pdf)
  }
  unlinkSync(staged)
  rmdirSync(dir)
  assert.equal(fileSha256(input), hash)
  const [first, ...steps] = raw
    .trim()
    .split(/\r?\n---\r?\n/)
    .map((block) => block.split(/\r?\n/))
  const version = first.shift()
  const bullet = operation === 'theme' ? steps.pop()[0] : undefined
  assert.equal(steps.length, operation === 'reset' ? 2 : 1)
  return {
    version,
    bullet,
    before: snapshot(first),
    ...(operation === 'reset' ? { moved: snapshot(steps[0]) } : {}),
    after: snapshot(steps.at(-1)),
  }
}
