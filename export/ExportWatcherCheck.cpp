#include "export/ExportWatcher.h"
#ifndef NOMINMAX
 #define NOMINMAX
#endif
#include <windows.h>

#include <iostream>
#include <thread>

using juce::File;
using juce::String;

static juce::StringArray failures;
static void expect (bool ok, const String& why) { if (! ok) failures.add (why); }

static File put (const File& f, const String& text)
{
    f.getParentDirectory().createDirectory();
    expect (f.replaceWithText (text), "test could not write " + f.getFullPathName());
    return f;
}

static void makeJunction (const File& link, const File& target)
{
    juce::ChildProcess make;
    expect (make.start ("cmd /c mklink /J \"" + link.getFullPathName() + "\" \"" + target.getFullPathName() + "\"") && make.waitForProcessToFinish (5000)
                && link.isDirectory(), "test could not make a junction");
}

static bool waitSettled (ExportWatcher& w, int ms)
{
    for (const auto end = juce::Time::currentTimeMillis() + ms; juce::Time::currentTimeMillis() < end; juce::Thread::sleep (20))
        if (w.settled()) return true;
    return false;
}

static void checkWatcher (const File& root)
{
    const auto dir = root.getChildFile ("exports");
    const auto sample = put (dir.getChildFile ("sample.wav"), "old sample");
    put (dir.getChildFile ("other.mp3"), "last week");
    juce::FileOutputStream sampleOpen (sample);
    juce::Thread::sleep (300);

    const auto name = "\\\\.\\pipe\\typeout-check-" + juce::Uuid().toString();
    const auto server = CreateNamedPipeW (name.toWideCharPointer(), PIPE_ACCESS_DUPLEX, PIPE_TYPE_BYTE, 1, 64, 64, 0, nullptr);
    const auto client = CreateFileW (name.toWideCharPointer(), GENERIC_READ | GENERIC_WRITE, 0, nullptr, OPEN_EXISTING, 0, nullptr);
    std::thread reader ([server] { char c; DWORD got; ReadFile (server, &c, 1, &got, nullptr); });
    juce::Thread::sleep (100);

    juce::int64 quit = 0;
    {
        ExportWatcher w;
        const auto ownRecording = dir.getChildFile ("typeout rec.wav");
        const auto junction = root.getChildFile ("junction");
        makeJunction (junction, dir);
        w.ignore (junction.getChildFile (ownRecording.getFileName()));
        w.start();
        juce::FileOutputStream own (ownRecording);
        own.writeText ("mine", false, false, nullptr);

        const auto song = dir.getChildFile ("song.wav");
        auto out = std::make_unique<juce::FileOutputStream> (song);
        out->writeText ("first part", false, false, nullptr);
        out->flush();
        auto other = std::make_unique<juce::FileOutputStream> (dir.getChildFile ("other.wav"));
        other->writeText ("also exported", false, false, nullptr);
        put (dir.getChildFile ("unrelated.wav"), "written and closed by someone else");
        juce::FileInputStream reading (put (dir.getChildFile ("read.wav"), "only read"));
        auto empty = std::make_unique<juce::FileOutputStream> (dir.getChildFile ("empty.wav"));
        juce::Thread::sleep (1500);
        expect (w.files().contains (song), "open export not seen");

        w.ended();
        juce::Thread::sleep (1500);
        expect (! w.settled(), "settled while the export was still open");
        out.reset();
        empty.reset();
        other.reset();
        const auto mp3 = put (dir.getChildFile ("song.mp3"), "made after the sound");
        const auto closed = juce::Time::currentTimeMillis();
        expect (waitSettled (w, 4000), "never settled");
        expect (juce::Time::currentTimeMillis() - closed >= 900, "settled without a quiet second");
        juce::StringArray got;
        for (const auto& f : w.files()) got.add (f.getFileName());
        got.sort (true);
        expect (got == juce::StringArray { "other.wav", "song.mp3", "song.wav" }, "wrong exports: " + got.joinIntoString (", "));

        w.start();
        expect (w.files().isEmpty() && ! w.settled(), "start did not forget the last export");
        w.ended();
        const auto from = juce::Time::currentTimeMillis();
        expect (waitSettled (w, 13000) && juce::Time::currentTimeMillis() - from >= 9500, "empty export did not settle at about 10 s");
        expect (w.files().isEmpty(), "found an export that never happened");

        w.start();
        const auto late = dir.getChildFile ("late.wav");
        juce::FileOutputStream lateOpen (late);
        juce::Thread::sleep (300);
        expect (w.files().contains (late), "second export not seen");
        w.cancel();
        juce::Thread::sleep (300);
        expect (w.files().isEmpty(), "cancel kept something");
        w.start();
        juce::Thread::sleep (200);
        quit = juce::Time::currentTimeMillis();
    }
    expect (juce::Time::currentTimeMillis() - quit < 1000, "destructor was slow");

    DWORD wrote;
    WriteFile (client, "x", 1, &wrote, nullptr);
    reader.join();
    CloseHandle (client);
    CloseHandle (server);
}

int main()
{
    const auto root = File::getSpecialLocation (File::tempDirectory).getChildFile ("typeout-watchercheck-" + juce::Uuid().toString());
    checkWatcher (root);
    RemoveDirectoryW (root.getChildFile ("junction").getFullPathName().toWideCharPointer());
    root.deleteRecursively();
    std::cout << (failures.isEmpty() ? String ("ok") : "FAIL " + failures.joinIntoString ("; ")) << std::endl;
    return failures.isEmpty() ? 0 : 1;
}
