#include "plugin/Processor.h"
#include "plugin/Answers.h"
#include "waveform/Peaks.h"

void Processor::processBlock (juce::AudioBuffer<float>& audio, juce::MidiBuffer&)
{
    if (! listening.load() || ! isNonRealtime() || audio.getNumSamples() == 0 || audio.getNumChannels() < 2) return;

    const juce::ScopedLock sl (lock);
    if (phase == Phase::waiting) beginExport();
    if (phase != Phase::exporting || ! catching) return;

    released = false;
    lastBlock = juce::Time::getMillisecondCounter();
    if (bpm == 0)
        if (auto* head = getPlayHead())
            if (const auto position = head->getPosition())
                if (const auto tempo = position->getBpm(); tempo && *tempo >= 1 && *tempo < 1000)
                    bpm = juce::roundToInt (*tempo);

    if (writer != nullptr && ! writer->writeFromAudioSampleBuffer (audio, 0, audio.getNumSamples()))
        writeFailed = true;
    caught += audio.getNumSamples();

    for (int at = 0; at < audio.getNumSamples();)
    {
        const int n = juce::jmin (slicePerLevel - sliceLength, audio.getNumSamples() - at);
        for (int c = 0; c < 2; ++c)
            slice = juce::jmax (slice, audio.getMagnitude (c, at, n));
        loudest = juce::jmax (loudest, slice);
        at += n;
        if ((sliceLength += n) == slicePerLevel)
        {
            levels.push_back (slice);
            slice = 0;
            sliceLength = 0;
        }
    }
}

void Processor::beginExport()
{
    exportDir = temp.getChildFile (juce::String (++exportCount));
    exportDir.createDirectory();
    const auto wav = exportDir.getChildFile ("beat.wav");
    watcher.start();
    watcher.ignore (wav);

    rate = getSampleRate() > 0 ? getSampleRate() : 44100;
    std::unique_ptr<juce::OutputStream> stream = wav.createOutputStream();
    if (stream != nullptr)
        writer = juce::WavAudioFormat().createWriterFor (stream, juce::AudioFormatWriterOptions{}
            .withSampleRate (rate).withNumChannels (2).withBitsPerSample (24));
    writeFailed = writer == nullptr;
    catching = true;
    levels.clear();
    loudest = 0;
    slice = 0;
    sliceLength = 0;
    caught = 0;
    bpm = 0;
    setPhase (Phase::exporting);
}

void Processor::cancelExport()
{
    writer.reset();
    catching = false;
    watcher.cancel();
    exportDir.deleteRecursively();
    exportDir = juce::File();
}

bool Processor::useless() const { return (double) caught < rate / 2 || loudest < 1.0e-4f; }

bool Processor::exportOver()
{
    if (phase == Phase::exporting && catching)
    {
        // FL switches modes in odd orders around an export, so only a quiet gap ends it.
        const auto quiet = juce::Time::getMillisecondCounter() - lastBlock;
        if ((! isNonRealtime() && quiet > 700) || (released && quiet > 2000) || quiet > 60000)
        {
            catching = false;
            writer.reset();
            watcher.ended();
        }
    }
    return phase == Phase::exporting && ! catching && (useless() || watcher.settled());
}

void Processor::finishExport()
{
    juce::File dir;
    int tempo = 0;
    bool unsaved = false, tooShort = false, silent = false;
    {
        const juce::ScopedLock sl (lock);
        dir = exportDir;
        tempo = bpm;
        unsaved = writeFailed;
        tooShort = (double) caught < rate / 2;
        silent = ! tooShort && useless();
    }

    auto next = std::make_unique<Beat>();
    const char* problem = nullptr;
    const auto wav = dir.getChildFile ("beat.wav");

    if (tooShort)
        problem = "That export was too short, export the whole beat";
    else if (silent)
        problem = "Export was silent, check TypeOut is on the master track";
    else
    {
        juce::Array<juce::File> written;
        for (const auto& f : watcher.files())
            if (f.existsAsFile() && ! f.isAChildOf (tempRoot))
                written.add (f);

        for (const auto& f : written)
            if (f.getFileNameWithoutExtension().equalsIgnoreCase (written[0].getFileNameWithoutExtension()))
                next->files.add (f);

        const bool ours = next->files.isEmpty();
        if (ours && unsaved)
            problem = "Couldn’t save the recording, check your disk space";
        else
        {
            if (ours) next->files.add (wav);
            next->name = next->files[0].getFileNameWithoutExtension();

            std::vector<juce::File> choices (next->files.begin(), next->files.end());
            std::stable_partition (choices.begin(), choices.end(), [] (const auto& f) { return f.hasFileExtension ("wav"); });
            choices.push_back (wav);
            for (const auto& f : choices)
                if (measure (f, next->secs, next->peaks))
                {
                    next->audio = f;
                    break;
                }

            if (next->audio == juce::File())
                problem = "Couldn’t read the exported file, export the beat again";
            else if (ours || next->audio == wav)
                next->temp = dir;
        }
    }

    const juce::ScopedLock sl (lock);
    if (phase != Phase::exporting || exportDir != dir) return;

    exportDir = juce::File();
    if (problem != nullptr)
    {
        dir.deleteRecursively();
        emit ("exportFailed", object ({ { "error", say (problem) } }));
    }
    else
    {
        if (next->temp == juce::File()) dir.deleteRecursively();
        next->id = juce::Uuid().toString();
        next->bpm = tempo;
        dropBeat();
        beat = std::move (next);
        emit ("beat", object ({ { "beat", beatVar() } }));
    }
    watcher.cancel();
    setPhase (Phase::idle);
}

void Processor::arm (bool on)
{
    const juce::ScopedLock sl (lock);
    if (on && phase == Phase::idle)
    {
        setPhase (Phase::waiting);
    }
    else if (! on && phase != Phase::idle)
    {
        if (phase == Phase::exporting) cancelExport();
        setPhase (Phase::idle);
    }
}

void Processor::removeBeat()
{
    const juce::ScopedLock sl (lock);
    dropBeat();
    if (phase == Phase::exporting)
    {
        cancelExport();
        setPhase (Phase::idle);
    }
}

void Processor::dropBeat()
{
    if (beat != nullptr && beat->temp != juce::File())
        beat->temp.deleteRecursively();
    beat.reset();
}

juce::var Processor::liveExport() const
{
    std::vector<float> heard;
    double secs = 0;
    {
        const juce::ScopedLock sl (lock);
        if (phase != Phase::exporting) return {};
        heard = levels;
        if (sliceLength > 0) heard.push_back (slice);
        secs = (double) caught / rate;
    }
    return object ({ { "secs", secs }, { "peaks", peaks200 (heard) } });
}
