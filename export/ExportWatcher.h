#pragma once
#include <juce_core/juce_core.h>

// FL Studio doesn't tell plugins what it exports to, but this code runs inside FL, so it can see which files FL is writing.
class ExportWatcher : private juce::Thread
{
public:
    ExportWatcher();
    ~ExportWatcher() override;

    void start();                         // the export has begun: forget the last one and look
    void ended();                         // the sound has ended; an MP3 may still be written after this
    void cancel();

    // Audio files written since start(), in the order they were seen. Only real exports: a sample FL has open was not written during the export.
    juce::Array<juce::File> files() const;
    bool settled() const;                 // after ended(): every file is closed and has stopped growing, or nothing turned up in time

    void ignore (const juce::File&);      // TypeOut's own recording

private:
    void run() override;
    struct State;
    std::unique_ptr<State> state;
};
