#pragma once
#include <juce_audio_utils/juce_audio_utils.h>
#include "export/ExportWatcher.h"
#include "plugin/Answers.h"
#include <deque>

// Never changes the sound. Catches FL's export when armed and owns the beat.
class Processor : public juce::AudioProcessor, private juce::Thread
{
public:
    Processor();
    ~Processor() override;

    void prepareToPlay (double, int) override {}
    void releaseResources() override { released = true; }
    void processBlock (juce::AudioBuffer<float>&, juce::MidiBuffer&) override;

    bool isBusesLayoutSupported (const BusesLayout& l) const override
    {
        return l.getMainInputChannelSet() == juce::AudioChannelSet::stereo() && l.getMainOutputChannelSet() == juce::AudioChannelSet::stereo();
    }

    juce::AudioProcessorEditor* createEditor() override;
    bool hasEditor() const override { return true; }
    const juce::String getName() const override { return "TypeOut"; }
    bool acceptsMidi() const override { return false; }
    bool producesMidi() const override { return false; }
    double getTailLengthSeconds() const override { return 0; }
    int getNumPrograms() override { return 1; }
    int getCurrentProgram() override { return 0; }
    void setCurrentProgram (int) override {}
    const juce::String getProgramName (int) override { return {}; }
    void changeProgramName (int, const juce::String&) override {}
    void getStateInformation (juce::MemoryBlock& state) override { state.replaceAll ("TypeOut1", 8); }
    void setStateInformation (const void*, int) override {}

    // The page's side, called on the message thread.
    juce::var state();
    void arm (bool);
    void removeBeat();
    void saveDraft (const juce::var&);

    struct Event { juce::int64 seq; juce::String name; juce::var data; };
    juce::int64 lastEvent() const;
    std::vector<Event> eventsAfter (juce::int64 seq) const;
    juce::var liveExport() const; // { secs, peaks } while exporting, else void

    juce::File beatFile (const juce::String& id) const;

private:
    enum class Phase { idle, waiting, exporting };

    struct Beat
    {
        juce::String id, name;
        double secs = 0;
        int bpm = 0;
        juce::var peaks;
        juce::Array<juce::File> files;
        juce::File audio;
        juce::File temp;
    };

    void run() override;
    void setPhase (Phase);
    const char* phaseName() const;
    void emit (const juce::String& name, const juce::var&);
    void beginExport();
    void cancelExport();
    void dropBeat();
    bool exportOver();
    void finishExport();
    bool useless() const;
    juce::var beatVar() const;

    const juce::File tempRoot, temp;
    std::unique_ptr<juce::FileOutputStream> inUse;

    mutable juce::CriticalSection lock;
    Phase phase = Phase::idle;
    std::atomic<bool> listening { false }, released { false };

    ExportWatcher watcher;
    std::unique_ptr<juce::AudioFormatWriter> writer;
    bool catching = false, writeFailed = false;
    float loudest = 0;
    juce::File exportDir;
    std::vector<float> levels;
    float slice = 0;
    int sliceLength = 0, bpm = 0, exportCount = 0;
    juce::int64 caught = 0;
    double rate = 44100;
    juce::uint32 lastBlock = 0;

    std::unique_ptr<Beat> beat;
    juce::var draft;

    std::deque<Event> events;
    juce::int64 eventCount = 0;
};
