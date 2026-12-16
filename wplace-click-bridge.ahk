#Requires AutoHotkey v2.0
#SingleInstance Force
CoordMode "Mouse", "Screen"

browser := 0
token := ""
lastSequence := 0
SetTimer ProcessClick, 16

F8:: {
    global browser, token, lastSequence, anchorX, anchorY, windowBounds
    candidate := WinExist("A")
    if !candidate || !RegExMatch(WinGetTitle(candidate), "\[WPH-AHK ([a-f0-9]{32}) CAL\]", &cal)
        return
    MouseGetPos ,, &underMouse
    if underMouse != candidate
        return

    point := Buffer(8)
    if !DllCall("GetPhysicalCursorPos", "Ptr", point)
        return
    anchorX := NumGet(point, 0, "Int")
    anchorY := NumGet(point, 4, "Int")
    browser := candidate
    token := cal[1]
    lastSequence := 0
    windowBounds := Bounds(browser)
    PressLeft()
}

F9:: {
    global browser
    browser := 0
}

Bounds(window) {
    WinGetPos &x, &y, &w, &h, window
    return x "," y "," w "," h
}

PressLeft() {
    Critical
    Send "{LButton Down}"
    try {
        Sleep 20
    } finally {
        Send "{LButton Up}"
    }
}

ProcessClick() {
    global browser, token, lastSequence, anchorX, anchorY, windowBounds
    if !browser || !WinActive(browser)
        return
    try {
        title := WinGetTitle(browser)
        if !RegExMatch(title, "\[WPH-AHK " token " TAP ([0-9]+) (-?[0-9]+) (-?[0-9]+)\]", &tap)
            return
        sequence := Integer(tap[1])
        if sequence <= lastSequence
            return
        lastSequence := sequence
        if Bounds(browser) != windowBounds {
            browser := 0
            return
        }
        x := anchorX + Integer(tap[2])
        y := anchorY + Integer(tap[3])
        if !DllCall("SetPhysicalCursorPos", "Int", x, "Int", y)
            return

        MouseGetPos ,, &underMouse
        if underMouse = browser && WinActive(browser) && WinGetTitle(browser) = title
            PressLeft()
    } catch TargetError {
        browser := 0
    }
}
