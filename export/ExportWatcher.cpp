#include "export/ExportWatcher.h"
#ifndef NOMINMAX
 #define NOMINMAX
#endif
#include <windows.h>
#include <winternl.h>

namespace
{
const char* const audioEndings[] = { ".wav", ".mp3" };
constexpr juce::int64 clockGrain = 50, quietMs = 1000, giveUpMs = 10000;

bool isAudio (const juce::String& path)
{
    for (auto* e : audioEndings)
        if (path.endsWithIgnoreCase (e)) return true;
    return false;
}

juce::int64 toMs (FILETIME t)
{
    return ((juce::int64) (((juce::uint64) t.dwHighDateTime << 32) | t.dwLowDateTime) - 116444736000000000LL) / 10000;
}

struct Open
{
    juce::String path;
    juce::int64 size, written, created;
};

juce::String withoutPrefix (juce::String path)
{
    if (path.startsWith ("\\\\?\\UNC\\")) return "\\\\" + path.substring (8);
    return path.startsWith ("\\\\?\\") ? path.substring (4) : path;
}

juce::File realPath (const juce::File& f)
{
    const auto h = CreateFileW (f.getParentDirectory().getFullPathName().toWideCharPointer(), 0, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
                                nullptr, OPEN_EXISTING, FILE_FLAG_BACKUP_SEMANTICS, nullptr);
    if (h == INVALID_HANDLE_VALUE) return f;
    wchar_t buffer[1024];
    const auto length = GetFinalPathNameByHandleW (h, buffer, 1024, 0);
    CloseHandle (h);
    return length == 0 || length >= 1024 ? f : juce::File (withoutPrefix (buffer)).getChildFile (f.getFileName());
}

// Only handles open for writing are looked at: asking for the access rights never blocks, and it leaves out samples FL only reads.
// shortcut: GetFileType didn't block on a pipe being read here (Windows 11 26300), move the scan to a disposable thread if a host ever hangs
std::vector<Open> openForWriting (const juce::Thread& thread)
{
    using Query = NTSTATUS (NTAPI*) (HANDLE, OBJECT_INFORMATION_CLASS, PVOID, ULONG, PULONG);
    static const auto query = reinterpret_cast<Query> (reinterpret_cast<void*> (GetProcAddress (GetModuleHandleW (L"ntdll.dll"), "NtQueryObject")));

    std::vector<Open> found;
    DWORD handles = 0, seen = 0;
    GetProcessHandleCount (GetCurrentProcess(), &handles);
    for (juce::pointer_sized_uint h = 4; query != nullptr && seen < handles && h < 0x100000 && ! thread.threadShouldExit(); h += 4) // handle values are multiples of 4
    {
        const auto handle = reinterpret_cast<HANDLE> (h);
        DWORD flags;
        if (! GetHandleInformation (handle, &flags)) continue;
        ++seen;
        PUBLIC_OBJECT_BASIC_INFORMATION basic {};
        if (query (handle, ObjectBasicInformation, &basic, sizeof (basic), nullptr) < 0 || (basic.GrantedAccess & FILE_WRITE_DATA) == 0
            || GetFileType (handle) != FILE_TYPE_DISK)
            continue;
        wchar_t buffer[1024];
        const auto length = GetFinalPathNameByHandleW (handle, buffer, 1024, 0);
        if (length == 0 || length >= 1024) continue;
        const auto path = withoutPrefix (buffer);
        BY_HANDLE_FILE_INFORMATION i {};
        if (isAudio (path) && GetFileInformationByHandle (handle, &i))
            found.push_back ({ path, ((juce::int64) i.nFileSizeHigh << 32) | i.nFileSizeLow, toMs (i.ftLastWriteTime), toMs (i.ftCreationTime) });
    }
    return found;
}
}

struct ExportWatcher::State
{
    struct Known
    {
        juce::File file;
        juce::int64 size;
    };

    juce::CriticalSection lock;
    std::vector<Known> known;
    juce::Array<juce::File> ignored;
    juce::int64 startedAt = 0, endedAt = 0, changedAt = 0;
    int run = 0;
    bool active = false, ended = false, settled = false;

    bool isNew (juce::int64 written, juce::int64 created) const
    {
        return juce::jmax (written, created) >= startedAt - clockGrain;
    }

    Known* see (const juce::File& f, juce::int64 size, juce::int64 written, juce::int64 created, juce::int64 now)
    {
        for (auto& k : known)
            if (k.file == f) return &k;
        if (ignored.contains (f) || ! isNew (written, created)) return nullptr;
        known.push_back ({ f, size });
        changedAt = now;
        return &known.back();
    }

    void take (const std::vector<Open>& open)
    {
        const auto now = juce::Time::currentTimeMillis();
        juce::Array<juce::File> stillOpen;
        for (const auto& o : open)
        {
            const juce::File f (o.path);
            if (auto* k = see (f, o.size, o.written, o.created, now))
            {
                stillOpen.add (f);
                if (k->size != o.size) { k->size = o.size; changedAt = now; }
            }
        }

        for (size_t n = 0; n < known.size(); ++n)
        {
            const auto file = known[n].file;
            for (auto* e : audioEndings)
            {
                const auto other = file.withFileExtension (e);
                if (other.existsAsFile())
                    see (other, other.getSize(), other.getLastModificationTime().toMilliseconds(), other.getCreationTime().toMilliseconds(), now);
            }
        }

        for (auto& k : known)
        {
            if (stillOpen.contains (k.file)) { changedAt = now; continue; }
            if (const auto size = k.file.getSize(); size != k.size) { k.size = size; changedAt = now; }
        }

        if (ended && (known.empty() ? now - endedAt >= giveUpMs : now - juce::jmax (changedAt, endedAt) >= quietMs))
        {
            settled = true;
            active = false;
        }
    }
};

ExportWatcher::ExportWatcher() : Thread ("TypeOut export watcher"), state (std::make_unique<State>()) {}

ExportWatcher::~ExportWatcher()
{
    signalThreadShouldExit();
    notify();
    stopThread (2000);
}

void ExportWatcher::start()
{
    {
        const juce::ScopedLock sl (state->lock);
        state->known.clear();
        state->startedAt = juce::Time::currentTimeMillis();
        state->active = true;
        state->ended = state->settled = false;
        ++state->run;
    }
    if (! isThreadRunning()) startThread();
    notify();
}

void ExportWatcher::ended()
{
    const juce::ScopedLock sl (state->lock);
    if (! state->active || state->ended) return;
    state->ended = true;
    state->endedAt = juce::Time::currentTimeMillis();
}

void ExportWatcher::cancel()
{
    const juce::ScopedLock sl (state->lock);
    state->known.clear();
    state->active = state->ended = state->settled = false;
    ++state->run;
}

juce::Array<juce::File> ExportWatcher::files() const
{
    const juce::ScopedLock sl (state->lock);
    juce::Array<juce::File> out;
    for (const auto& k : state->known)
        if (! state->settled || (k.file.existsAsFile() && k.file.getSize() > 0))
            out.add (k.file);
    return out;
}

bool ExportWatcher::settled() const
{
    const juce::ScopedLock sl (state->lock);
    return state->settled;
}

void ExportWatcher::ignore (const juce::File& f)
{
    const juce::ScopedLock sl (state->lock);
    const auto real = realPath (f);
    state->ignored.addIfNotAlreadyThere (real);
    std::erase_if (state->known, [&] (const State::Known& k) { return k.file == real; });
}

void ExportWatcher::run()
{
    while (! threadShouldExit())
    {
        int current;
        bool active;
        {
            const juce::ScopedLock sl (state->lock);
            current = state->run;
            active = state->active;
        }
        if (! active) { wait (-1); continue; }

        const auto open = openForWriting (*this);
        {
            const juce::ScopedLock sl (state->lock);
            if (state->run == current) state->take (open);
        }
        wait (50);
    }
}
