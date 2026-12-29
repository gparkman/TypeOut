#include <juce_audio_utils/juce_audio_utils.h>
#ifndef NOMINMAX
 #define NOMINMAX
#endif
#include <windows.h>
#include <iostream>

namespace
{
constexpr double rate = 44100;
constexpr int block = 512;

int fail (const juce::String& why) { std::cout << "FAIL " << why << std::endl; return 1; }

void makeMusic (juce::AudioBuffer<float>& audio, juce::int64 start, juce::Random& random)
{
    const double beat = rate * 60.0 / 152.0;
    for (int i = 0; i < audio.getNumSamples(); ++i)
    {
        const double at = (double) (start + i), inBeat = std::fmod (at, beat) / rate;
        const double kick = std::sin (juce::MathConstants<double>::twoPi * 55.0 * inBeat) * std::exp (-inBeat * 14.0);
        const double bass = 0.18 * std::sin (juce::MathConstants<double>::twoPi * 69.3 * at / rate);
        const double hat = 0.12 * (random.nextFloat() * 2 - 1) * std::exp (-std::fmod (at, beat / 2) / rate * 60.0);
        const auto v = (float) (0.6 * kick + bass + hat);
        audio.setSample (0, i, v);
        audio.setSample (1, i, v * 0.9f);
    }
}

bool passes (juce::AudioPluginInstance& plugin, juce::AudioBuffer<float>& audio)
{
    juce::AudioBuffer<float> before;
    before.makeCopyOf (audio);
    juce::MidiBuffer midi;
    plugin.processBlock (audio, midi);
    for (int c = 0; c < 2; ++c)
        if (std::memcmp (audio.getReadPointer (c), before.getReadPointer (c), sizeof (float) * (size_t) audio.getNumSamples()) != 0)
            return false;
    return true;
}

bool play (juce::AudioPluginInstance& plugin, double seconds)
{
    juce::Random random (2);
    juce::AudioBuffer<float> audio (2, block);
    for (juce::int64 at = 0; at < (juce::int64) (seconds * rate); at += block)
    {
        makeMusic (audio, at, random);
        if (! passes (plugin, audio)) return false;
    }
    return true;
}
}

int main (int argc, char** argv)
{
    if (argc < 3) return fail ("usage: HostCheck <plugin.vst3> <empty folder>");
    juce::ScopedJuceInitialiser_GUI gui;
    const auto here = juce::File::getCurrentWorkingDirectory();
    juce::MemoryBlock binary;
    here.getChildFile (juce::String::fromUTF8 (argv[1])).getChildFile ("Contents/x86_64-win/TypeOut.vst3").loadFileAsData (binary);
    if (std::string_view (static_cast<const char*> (binary.getData()), binary.getSize()).find ("TYPEOUT_TEST_DIR") == std::string_view::npos)
        return fail ("not a testing build, so it would use the real TypeOut folder");
    const auto folder = here.getChildFile (juce::String::fromUTF8 (argv[2]));
    folder.createDirectory();
    _wputenv_s (L"TYPEOUT_TEST_DIR", folder.getFullPathName().toWideCharPointer());

    juce::VST3PluginFormat format;
    juce::OwnedArray<juce::PluginDescription> found;
    format.findAllTypesForFile (found, juce::String::fromUTF8 (argv[1]));
    if (found.isEmpty()) return fail ("no plugin in that file");

    const auto temp = folder.getChildFile ("appdata").getChildFile ("temp");
    temp.getChildFile ("stale").getChildFile ("old.wav").create();

    juce::String error;
    auto plugin = format.createInstanceFromDescription (*found[0], rate, block, error);
    if (plugin == nullptr) return fail (error);

    if (temp.getChildFile ("stale").exists()) return fail ("kept an old temporary folder");
    const auto copies = [&] { return temp.findChildFiles (juce::File::findDirectories, false).size(); };
    {
        auto other = format.createInstanceFromDescription (*found[0], rate, block, error);
        if (other == nullptr) return fail (error);
        if (copies() != 2) return fail ("a second copy removed the first one's files");
    }
    if (copies() != 1) return fail ("closing one copy removed the other's files");

    if (plugin->getTotalNumInputChannels() != 2 || plugin->getTotalNumOutputChannels() != 2) return fail ("not stereo in and out");
    if (plugin->getTailLengthSeconds() != 0) return fail ("reports a tail");

    const auto caught = [&] { return folder.findChildFiles (juce::File::findFiles, true, "*.wav").size(); };
    plugin->prepareToPlay (rate, block);
    if (plugin->getLatencySamples() != 0) return fail ("reports latency");
    if (! play (*plugin, 3)) return fail ("normal playback was changed");
    if (caught() != 0) return fail ("caught normal playback");

    plugin->releaseResources();
    plugin->setNonRealtime (true);
    plugin->prepareToPlay (rate, block);
    if (! play (*plugin, 3)) return fail ("the export was changed");
    if (caught() != 0) return fail ("caught an export nobody asked for");
    plugin->releaseResources();
    plugin->setNonRealtime (false);

    plugin.reset();
    if (! temp.findChildFiles (juce::File::findFilesAndDirectories, false).isEmpty())
        return fail ("left temporary files behind");

    std::cout << "ok" << std::endl;
    return 0;
}
