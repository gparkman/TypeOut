#include "plugin/Processor.h"
#include "plugin/Paths.h"
#include <iostream>

using juce::File;
using juce::String;

juce::AudioProcessorEditor* Processor::createEditor() { return nullptr; }

static juce::StringArray failures;
static void expect (bool good, const String& why) { if (! good) failures.add (why); }

constexpr double rate = 44100;
constexpr int block = 512;

struct Tempo : juce::AudioPlayHead
{
    juce::Optional<PositionInfo> getPosition() const override
    {
        PositionInfo at;
        at.setBpm (152.4);
        return at;
    }
};

struct Host
{
    Processor& plugin;
    const File exports;
    std::unique_ptr<juce::FileOutputStream> file;
    double phase = 0;

    void offline (bool on)
    {
        plugin.releaseResources();
        plugin.setNonRealtime (on);
        plugin.setRateAndBufferSizeDetails (rate, block);
        plugin.prepareToPlay (rate, block);
    }

    void render (double seconds, float loudness = 0.5f)
    {
        juce::MidiBuffer midi;
        juce::AudioBuffer<float> audio (2, block);
        for (double at = 0; at < seconds * rate; at += block)
        {
            for (int i = 0; i < block; ++i, phase += 0.05)
                for (int c = 0; c < 2; ++c) audio.setSample (c, i, loudness * (float) std::sin (phase));
            if (file != nullptr) file->writeRepeatedByte (1, block * 4);
            plugin.processBlock (audio, midi);
        }
        if (file != nullptr) file->flush();
    }

    File start (const String& name)
    {
        const auto path = exports.getChildFile (name);
        path.deleteFile();
        file = std::make_unique<juce::FileOutputStream> (path);
        if (name.endsWith (".wav"))
        {
            juce::MemoryOutputStream header;
            header << "RIFF"; header.writeInt (36); header << "WAVEfmt "; header.writeInt (16); header.writeShort (1); header.writeShort (2);
            header.writeInt ((int) rate); header.writeInt ((int) rate * 4); header.writeShort (4); header.writeShort (16); header << "data"; header.writeInt (0);
            file->write (header.getData(), header.getDataSize());
        }
        offline (true);
        return path;
    }

    void finish()
    {
        juce::Thread::sleep (200);
        if (file != nullptr && file->getFile().hasFileExtension ("wav"))
        {
            const auto size = (int) file->getPosition();
            file->setPosition (4);
            file->writeInt (size - 8);
            file->setPosition (40);
            file->writeInt (size - 44);
        }
        file.reset();
        offline (false);
    }

    String now() const { return plugin.state()["phase"].toString(); }
    String beat() const { return plugin.state()["beat"]["id"].toString(); }

    bool becomes (const String& phaseName, int ms) const
    {
        for (const auto end = juce::Time::currentTimeMillis() + ms; juce::Time::currentTimeMillis() < end; juce::Thread::sleep (20))
            if (now() == phaseName) return true;
        return false;
    }

    String errorAfter (juce::int64 seq) const
    {
        for (const auto& e : plugin.eventsAfter (seq))
            if (e.name == "exportFailed") return e.data["error"].toString();
        return "nothing";
    }
};

static int recordings (const File& root) { return root.getChildFile ("appdata/temp").findChildFiles (File::findFiles, true, "*.wav").size(); }

static void checkExports (Processor& plugin, Host& fl, const File& root)
{
    juce::MemoryBlock state;
    plugin.getStateInformation (state);
    expect (state == juce::MemoryBlock ("TypeOut1", 8), "saved state changed, so old projects may not load");
    plugin.setStateInformation ("something else", 14);
    expect (fl.now() == "idle" && plugin.state()["beat"].isVoid(), "loading a project started something");

    plugin.saveDraft ("what the page looks like");
    expect (plugin.state()["draft"] == "what the page looks like", "the page's draft was not kept");

    plugin.arm (true);
    fl.offline (false);
    fl.render (1);
    expect (fl.now() == "waiting", "normal playback counted as an export");

    Tempo tempo;
    plugin.setPlayHead (&tempo);
    const auto song = fl.start ("night drive.wav");
    fl.render (2);
    expect (fl.now() == "exporting", "the export was not noticed");
    juce::Thread::sleep (1500);
    expect (fl.now() == "exporting" && fl.beat().isEmpty(), "a slow moment ended the export");
    fl.offline (false);
    juce::Thread::sleep (200);
    fl.offline (true);
    fl.render (2);
    expect (fl.now() == "exporting" && fl.beat().isEmpty(), "a short switch to normal playback ended the export");
    fl.offline (false);
    juce::Thread::sleep (1200);
    expect (fl.now() == "exporting", "the export ended while its file was still open");
    fl.finish();
    expect (fl.becomes ("idle", 5000), "the export never ended");
    const auto beat = plugin.state()["beat"];
    expect (beat["name"] == "night drive" && std::abs ((double) beat["secs"] - 4) < 0.1, "wrong beat: " + juce::JSON::toString (beat, true));
    expect ((int) beat["bpm"] == 152, "FL's BPM was not used: " + beat["bpm"].toString());
    expect (plugin.beatFile (fl.beat()) == song, "the beat is not the exported file");
    expect (plugin.beatFile ("../night drive.wav") == File() && plugin.beatFile (song.getFullPathName()) == File(), "a path was served as a beat");
    expect (recordings (root) == 0, "the recording stayed after the exported file was found");

    const auto kept = fl.beat();
    const std::pair<double, const char*> bad[] { { 0.2, "too short" }, { 1, "silent" } };
    for (auto& [seconds, message] : bad)
    {
        const auto seq = plugin.lastEvent();
        plugin.arm (true);
        const auto wrong = fl.start ("wrong.wav");
        fl.render (seconds, 0);
        fl.finish();
        expect (fl.becomes ("idle", 5000) && fl.errorAfter (seq).contains (message), String (message) + " export gave: " + fl.errorAfter (seq));
        expect (fl.beat() == kept && wrong.existsAsFile() && recordings (root) == 0, String (message) + " export lost a beat or a file");
    }

    plugin.arm (true);
    const auto half = fl.start ("half.wav");
    fl.render (1);
    plugin.arm (false);
    fl.finish();
    expect (fl.now() == "idle" && fl.beat() == kept && half.existsAsFile() && recordings (root) == 0, "cancelling an export lost a beat or left a recording");

    plugin.removeBeat();
    expect (fl.beat().isEmpty() && song.existsAsFile(), "removing the beat deleted the exported file");

    plugin.setPlayHead (nullptr);
    plugin.arm (true);
    const auto mp3 = fl.exports.getChildFile ("day drive.mp3");
    fl.offline (true);
    {
        juce::FileOutputStream out (mp3);
        for (int frame = 0; frame < 230; ++frame) // 230 silent MP3 frames last 6 seconds
        {
            out.writeIntBigEndian ((int) 0xfffb9064);
            out.writeRepeatedByte (0, 413);
        }
        out.flush();
        fl.render (1);
        juce::Thread::sleep (200);
    }
    fl.offline (false);
    expect (fl.becomes ("idle", 5000), "the mp3 export never ended");
    const auto sound = plugin.state()["beat"];
    expect (sound["name"] == "day drive" && plugin.beatFile (sound["id"].toString()) == mp3 && std::abs ((double) sound["secs"] - 6) < 0.1,
            "the exported mp3 was not used: " + juce::JSON::toString (sound, true));
    expect ((int) sound["bpm"] == 0, "a beat got the BPM of the one before it");
    plugin.removeBeat();

    plugin.arm (true);
    const auto other = fl.start ("night drive.flac");
    fl.render (1);
    fl.offline (false);
    juce::Thread::sleep (200);
    fl.offline (true);
    fl.render (0.5);
    juce::Thread::sleep (1500);
    fl.render (0.5);
    fl.finish();
    expect (fl.becomes ("idle", 14000), "an export with no usable file never ended");
    const auto own = plugin.state()["beat"];
    expect (own["name"] == "beat" && plugin.beatFile (own["id"].toString()).getFileName() == "beat.wav" && std::abs ((double) own["secs"] - 2) < 0.1 && recordings (root) == 1,
            "TypeOut's own recording was not used or is cut short: " + juce::JSON::toString (own, true));
    plugin.removeBeat();
    expect (recordings (root) == 0 && other.existsAsFile(), "removing a recorded beat kept the recording or deleted FL's file");
}

int main()
{
    juce::ScopedJuceInitialiser_GUI gui;
    const auto root = File::getSpecialLocation (File::tempDirectory).getChildFile ("typeout-exportcheck-" + juce::Uuid().toString());
    root.getChildFile ("exports").createDirectory();
    _wputenv_s (L"TYPEOUT_TEST_DIR", root.getFullPathName().toWideCharPointer());
    if (! paths::appData().isAChildOf (root))
    {
        std::cout << "FAIL this is not a testing build" << std::endl;
        return 1;
    }
    {
        Processor plugin;
        Host fl { plugin, root.getChildFile ("exports") };
        checkExports (plugin, fl, root);
    }
    expect (root.getChildFile ("appdata/temp").getNumberOfChildFiles (File::findFilesAndDirectories) == 0, "left temporary files behind");
    expect (root.getChildFile ("exports").getNumberOfChildFiles (File::findFiles) == 5, "an exported file was deleted");
    root.deleteRecursively();
    std::cout << (failures.isEmpty() ? String ("ok") : "FAIL " + failures.joinIntoString ("; ")) << std::endl;
    return failures.isEmpty() ? 0 : 1;
}
