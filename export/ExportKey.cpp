#include "export/ExportKey.h"
#include <windows.h>
#include <vector>

void pressExportKey (void* editorWindow)
{
    const auto editor = static_cast<HWND> (editorWindow);
    DWORD front = 0;
    GetWindowThreadProcessId (GetForegroundWindow(), &front);
    if (editor == nullptr || front != GetCurrentProcessId()) return;

    auto main = GetAncestor (editor, GA_ROOT);
    while (auto owner = GetWindow (main, GW_OWNER))
    {
        if (! IsWindowVisible (owner)) break;
        main = owner;
    }
    SetForegroundWindow (main);
    SetFocus (main);
    const auto focus = GetFocus(); // FL hands it on to its own frame around the plugin
    if (GetForegroundWindow() != main || (focus != main && ! IsChild (main, focus))
        || focus == editor || IsChild (editor, focus)) return;

    std::vector<INPUT> keys;
    const auto key = [&] (WORD code, bool up)
    {
        INPUT i {};
        i.type = INPUT_KEYBOARD;
        i.ki.wVk = code;
        i.ki.wScan = (WORD) MapVirtualKeyW (code, MAPVK_VK_TO_VSC);
        i.ki.dwFlags = up ? KEYEVENTF_KEYUP : 0;
        keys.push_back (i);
    };
    const bool ctrlHeld = (GetAsyncKeyState (VK_CONTROL) & 0x8000) != 0;
    if ((GetAsyncKeyState ('R') & 0x8000) != 0) key ('R', true); // or FL takes ours for a key repeat
    if (! ctrlHeld) key (VK_CONTROL, false);
    key ('R', false);
    key ('R', true);
    if (! ctrlHeld) key (VK_CONTROL, true);
    SendInput ((UINT) keys.size(), keys.data(), sizeof (INPUT));
}
